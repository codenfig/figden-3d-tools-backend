const crypto = require('crypto');

const API_BASE = 'https://api.flutterwave.com/v3';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${requiredEnv('FLW_SECRET_KEY')}`,
      'Content-Type': 'application/json',
      accept: 'application/json',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(20000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status !== 'success') {
    const error = new Error('Flutterwave request failed.');
    error.providerStatus = response.status;
    throw error;
  }
  return body;
}

function createTxRef() {
  return `figden_${crypto.randomUUID().replace(/-/g, '')}`;
}

async function createCheckout({ txRef, amount, currency, customer, orderId, orderNumber }) {
  const redirectUrl = requiredEnv('FLW_REDIRECT_URL');
  const paymentOptions = currency === 'TZS'
    ? (process.env.FLW_TZS_PAYMENT_OPTIONS || 'card,mobilemoneytanzania')
    : (process.env.FLW_INTL_PAYMENT_OPTIONS || 'card');
  return request('/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: txRef,
      amount,
      currency,
      redirect_url: redirectUrl,
      payment_options: paymentOptions,
      customer: { email: customer.email, name: customer.fullName },
      customizations: { title: 'Figden 3D Tools', description: `Payment for order ${orderNumber}` },
      meta: { figden_order_id: orderId, figden_order_number: orderNumber }
    })
  });
}

async function verifyTransaction(transactionId) {
  if (!/^\d+$/.test(String(transactionId))) throw new Error('Invalid provider transaction identifier.');
  return request(`/transactions/${encodeURIComponent(String(transactionId))}/verify`, { method: 'GET' });
}

function verifyWebhookSignature(signature) {
  const secret = process.env.FLW_SECRET_HASH;
  if (!secret || typeof signature !== 'string') return false;
  const expected = Buffer.from(secret);
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

module.exports = { createTxRef, createCheckout, verifyTransaction, verifyWebhookSignature };
