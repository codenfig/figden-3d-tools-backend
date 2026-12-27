const { Transaction } = require('sequelize');
const sequelize = require('../../config/database');
const User = require('../users/user.model');
const { Order, OrderItem } = require('../commerce/commerce.models');
const { PaymentAttempt, PaymentWebhookEvent } = require('./payment.models');
const finance = require('../finance/finance.service');
const flutterwave = require('./flutterwave.service');

const toMinor = value => {
  const text = String(value);
  if (!/^\\d{1,12}(\\.\\d{1,2})?$/.test(text)) throw new Error('Invalid stored order amount.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
};

async function createCheckout(req, res) {
  const customer = await User.findByPk(req.user.id, { attributes: ['id', 'fullName', 'email'] });
  if (!customer) return res.status(404).json({ success: false, message: 'Customer not found.' });

  // Serialize checkout creation per order. A concurrent request will see the
  // INITIATING attempt and must not create a second provider checkout session.
  const result = await sequelize.transaction({
    isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED
  }, async transaction => {
    const order = await Order.findOne({
      where: { id: req.params.orderId, userId: req.user.id },
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!order) return { notFound: true };
    if (order.status !== 'PENDING_PAYMENT' || order.paymentStatus !== 'UNPAID') return { conflict: true };

    const existing = await PaymentAttempt.findOne({
      where: { orderId: order.id, status: ['INITIATING', 'PENDING'] },
      order: [['createdAt', 'DESC']],
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (existing?.checkoutUrl) return { existing };
    if (existing) return { initializing: true };

    const txRef = flutterwave.createTxRef();
    const attempt = await PaymentAttempt.create({
      orderId: order.id, userId: req.user.id, provider: 'FLUTTERWAVE', txRef,
      status: 'INITIATING', amount: order.totalAmount, currency: order.currency
    }, { transaction });
    return { order, attempt };
  });

  if (result.notFound) return res.status(404).json({ success: false, message: 'Order not found.' });
  if (result.conflict) return res.status(409).json({ success: false, message: 'This order is not awaiting payment.' });
  if (result.existing) {
    const a = result.existing;
    return res.json({ success: true, data: { paymentUrl: a.checkoutUrl, txRef: a.txRef, status: a.status } });
  }
  if (result.initializing) {
    return res.status(409).json({ success: false, message: 'Payment checkout is already being initialized. Please retry shortly.' });
  }

  const { order, attempt } = result;
  try {
    const response = await flutterwave.createCheckout({
      txRef: attempt.txRef, amount: order.totalAmount, currency: order.currency, customer,
      orderId: order.id, orderNumber: order.orderNumber
    });
    const checkoutUrl = response.data?.link;
    if (!checkoutUrl || !checkoutUrl.startsWith('https://')) throw new Error('Payment provider did not return a valid checkout URL.');
    await attempt.update({ status: 'PENDING', checkoutUrl, providerResponse: { status: response.status, message: response.message } });
    return res.status(201).json({ success: true, message: 'Continue to the payment provider to complete payment.', data: { paymentUrl: checkoutUrl, txRef: attempt.txRef, status: 'PENDING' } });
  } catch (_error) {
    await attempt.update({ status: 'FAILED' });
    return res.status(502).json({ success: false, message: 'Unable to start payment. Please try again later.' });
  }
}

async function verifyAndApplyPayment({ transactionId, expectedTxRef }) {
  const response = await flutterwave.verifyTransaction(transactionId);
  const tx = response.data;
  if (!tx || tx.tx_ref !== expectedTxRef) throw new Error('Provider transaction reference mismatch.');
  const attempt = await PaymentAttempt.findOne({ where: { txRef: expectedTxRef, provider: 'FLUTTERWAVE' } });
  if (!attempt) throw new Error('Payment attempt not found.');
  const order = await Order.findByPk(attempt.orderId);
  if (!order) throw new Error('Order not found for payment attempt.');

  const expectedAmount = toMinor(attempt.amount);
  const actualAmount = toMinor(tx.amount);
  if (tx.status !== 'successful' || tx.currency !== attempt.currency || actualAmount !== expectedAmount) {
    if (tx.status === 'successful') await attempt.update({ status: 'REQUIRES_REVIEW', providerTransactionId: String(tx.id), providerResponse: { status: tx.status, currency: tx.currency, amount: String(tx.amount) } });
    else if (!['SUCCESSFUL', 'REQUIRES_REVIEW'].includes(attempt.status)) await attempt.update({ status: 'FAILED', providerTransactionId: String(tx.id) });
    return { paid: false, reason: 'Payment is not successful or does not exactly match the expected amount and currency.' };
  }

  return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
    const lockedAttempt = await PaymentAttempt.findByPk(attempt.id, { transaction, lock: transaction.LOCK.UPDATE });
    const lockedOrder = await Order.findByPk(order.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (lockedAttempt.status === 'SUCCESSFUL' && lockedOrder.paymentStatus === 'PAID') return { paid: true, duplicate: true };
    if (lockedOrder.paymentStatus === 'PAID') return { paid: false, reason: 'Order already has a successful payment.' };
    const items = await OrderItem.findAll({ where: { orderId: lockedOrder.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!items.length) throw new Error('Paid order has no order items; manual review is required.');
    await finance.allocatePaidOrder({ order: lockedOrder, items }, transaction);
    await lockedAttempt.update({
      status: 'SUCCESSFUL', providerTransactionId: String(tx.id), verifiedAt: new Date(),
      providerResponse: { status: tx.status, currency: tx.currency, amount: String(tx.amount), flwRef: tx.flw_ref || null }
    }, { transaction });
    await lockedOrder.update({ status: 'PAID', paymentStatus: 'PAID' }, { transaction });
    return { paid: true };
  });
}

async function webhook(req, res) {
  if (!flutterwave.verifyWebhookSignature(req.get('verif-hash'))) {
    return res.status(401).json({ success: false, message: 'Invalid webhook signature.' });
  }
  const payload = req.body || {};
  const data = payload.data || {};
  const eventKey = data.id ? String(data.id) : null;
  const txRef = data.tx_ref;
  if (payload.event !== 'charge.completed' || !eventKey || !txRef) return res.status(200).json({ received: true, ignored: true });

  try {
    // Persist receipt before contacting the provider. If processing fails or the
    // process restarts, a webhook retry can resume the unprocessed event.
    const [event] = await PaymentWebhookEvent.findOrCreate({
      where: { provider: 'FLUTTERWAVE', eventKey },
      defaults: {
        provider: 'FLUTTERWAVE', eventKey, txRef,
        payload: { event: payload.event, data: { id: data.id, tx_ref: txRef, status: data.status || null, amount: data.amount || null, currency: data.currency || null } }
      }
    });
    if (event.processedAt) return res.status(200).json({ received: true, paid: true, duplicate: true });

    const verified = await verifyAndApplyPayment({ transactionId: eventKey, expectedTxRef: txRef });
    await event.update({ processedAt: new Date() });
    return res.status(200).json({ received: true, paid: verified.paid });
  } catch (_error) {
    return res.status(500).json({ received: true, processed: false });
  }
}

async function callback(req, res) {
  const transactionId = req.query.transaction_id;
  const txRef = req.query.tx_ref;
  let result = { paid: false };
  let orderId = '';
  if (typeof transactionId === 'string' && typeof txRef === 'string') {
    try {
      const attempt = await PaymentAttempt.findOne({ where: { txRef, provider: 'FLUTTERWAVE' } });
      if (attempt) {
        orderId = attempt.orderId;
        result = await verifyAndApplyPayment({ transactionId, expectedTxRef: txRef });
      }
    } catch (_error) { result = { paid: false }; }
  }
  const frontend = (process.env.FRONTEND_URL || 'http://localhost:4200').split(',')[0].trim().replace(/\\/$/, '');
  const params = new URLSearchParams({ status: result.paid ? 'success' : 'pending', ...(orderId ? { orderId } : {}) });
  return res.redirect(303, `${frontend}/payment-result?${params.toString()}`);
}

async function getOrderPaymentStatus(req, res) {
  const order = await Order.findOne({ where: { id: req.params.orderId, userId: req.user.id } });
  if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
  const attempt = await PaymentAttempt.findOne({ where: { orderId: order.id }, order: [['createdAt', 'DESC']] });
  return res.json({ success: true, data: { orderStatus: order.status, paymentStatus: order.paymentStatus, paymentAttempt: attempt ? { provider: attempt.provider, status: attempt.status, txRef: attempt.txRef } : null } });
}

module.exports = { createCheckout, webhook, callback, getOrderPaymentStatus };
