const { Transaction } = require('sequelize');
const sequelize = require('../../config/database');
const { SellerWallet, LedgerEntry, PayoutRequest } = require('./finance.models');

const cents = value => {
  const text = String(value);
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) throw new Error('Invalid monetary amount.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
};
const money = value => (Number(value) / 100).toFixed(2);
const columnFor = bucket => ({
  PENDING: 'pendingBalance', AVAILABLE: 'availableBalance',
  RESERVED: 'reservedBalance', PAID_OUT: 'paidOutBalance'
})[bucket];

const PAYOUT_TRANSITIONS = Object.freeze({
  REQUESTED: Object.freeze(['APPROVED', 'CANCELLED']),
  APPROVED: Object.freeze(['PAID', 'FAILED', 'CANCELLED']),
  PAID: Object.freeze([]),
  FAILED: Object.freeze([]),
  CANCELLED: Object.freeze([])
});

function canTransitionPayout(current, next) {
  return (PAYOUT_TRANSITIONS[current] || []).includes(next);
}

async function getOrCreateWallet({ sellerId = null, currency, ownerType = 'SELLER' }, transaction) {
  const normalizedCurrency = String(currency || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) throw new Error('Invalid wallet currency.');
  if (!['SELLER', 'PLATFORM'].includes(ownerType)) throw new Error('Invalid wallet owner type.');
  if (ownerType === 'SELLER' && !sellerId) throw new Error('A seller ID is required for seller wallets.');
  if (ownerType === 'PLATFORM' && sellerId !== null) throw new Error('Platform wallets cannot have a seller ID.');

  const where = ownerType === 'PLATFORM'
    ? { ownerType, sellerId: null, currency: normalizedCurrency }
    : { ownerType, sellerId, currency: normalizedCurrency };
  await SellerWallet.findOrCreate({
    where, defaults: { ...where }, transaction,
    lock: transaction?.LOCK.UPDATE
  });

  // Explicitly lock the persisted row. Every balance mutation must serialize
  // against other postings to this wallet, including concurrent order payments.
  return SellerWallet.findOne({
    where, transaction, lock: transaction?.LOCK.UPDATE
  });
}

async function postEntry({ wallet, entryType, bucket, direction, amount, currency, idempotencyKey, orderId = null, orderItemId = null, payoutRequestId = null, description, metadata = null }, transaction) {
  const value = cents(amount);
  if (value <= 0n) throw new Error('Ledger amount must be positive.');
  const existing = await LedgerEntry.findOne({ where: { idempotencyKey }, transaction });
  if (existing) {
    const samePosting = existing.walletId === wallet.id &&
      existing.entryType === entryType && existing.bucket === bucket &&
      existing.direction === direction && cents(existing.amount) === value &&
      existing.currency === currency;
    if (!samePosting) throw Object.assign(new Error('Idempotency key was already used for a different ledger posting.'), { status: 409 });
    return existing;
  }
  const column = columnFor(bucket);
  if (!column || !['CREDIT', 'DEBIT'].includes(direction)) throw new Error('Invalid ledger posting instruction.');
  const current = cents(wallet[column]);
  const next = direction === 'CREDIT' ? current + value : current - value;
  if (next < 0n) throw new Error(`Insufficient ${bucket.toLowerCase()} balance.`);
  await wallet.update({ [column]: money(next) }, { transaction });
  return LedgerEntry.create({
    walletId: wallet.id, entryType, bucket, direction, amount: money(value), currency,
    idempotencyKey, orderId, orderItemId, payoutRequestId, description, metadata
  }, { transaction });
}

async function moveBalance({ wallet, from, to, amount, key, entryType, description, payoutRequestId = null, metadata = null }, transaction) {
  if (!columnFor(from) || !columnFor(to) || from === to) throw new Error('Invalid balance transfer.');
  const value = money(cents(amount));
  await postEntry({ wallet, entryType, bucket: from, direction: 'DEBIT', amount: value, currency: wallet.currency, idempotencyKey: `${key}:debit`, description, payoutRequestId, metadata }, transaction);
  await postEntry({ wallet, entryType, bucket: to, direction: 'CREDIT', amount: value, currency: wallet.currency, idempotencyKey: `${key}:credit`, description, payoutRequestId, metadata }, transaction);
}

function samePayoutRequest(existing, requested) {
  return existing.sellerId === requested.sellerId &&
    existing.currency === requested.currency &&
    cents(existing.amount) === cents(requested.amount) &&
    (existing.sellerNote || null) === (requested.sellerNote || null);
}

async function createPayoutRequest({ sellerId, currency, amount, idempotencyKey, sellerNote = null }) {
  const normalizedCurrency = String(currency || '').toUpperCase();
  const normalizedAmount = money(cents(amount));
  if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) {
    throw Object.assign(new Error('A valid Idempotency-Key header is required.'), { status: 400 });
  }

  try {
    return await sequelize.transaction({
      isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE
    }, async transaction => {
      const wallet = await SellerWallet.findOne({
        where: { ownerType: 'SELLER', sellerId, currency: normalizedCurrency },
        transaction,
        lock: transaction.LOCK.UPDATE
      });
      if (!wallet) throw Object.assign(new Error('No wallet exists for this currency.'), { status: 409 });

      const requested = { sellerId, currency: normalizedCurrency, amount: normalizedAmount, sellerNote: sellerNote || null };
      const existing = await PayoutRequest.findOne({
        where: { sellerId, idempotencyKey }, transaction
      });
      if (existing) {
        if (!samePayoutRequest(existing, requested)) {
          throw Object.assign(new Error('Idempotency key was already used for a different payout request.'), { status: 409 });
        }
        return { payout: existing, replayed: true };
      }

      const payout = await PayoutRequest.create({
        ...requested, walletId: wallet.id, idempotencyKey, status: 'REQUESTED'
      }, { transaction });
      await moveBalance({
        wallet, from: 'AVAILABLE', to: 'RESERVED', amount: normalizedAmount,
        key: `payout:${payout.id}:reserve`, entryType: 'PAYOUT_RESERVED',
        payoutRequestId: payout.id, description: 'Seller payout request reserved'
      }, transaction);
      return { payout, replayed: false };
    });
  } catch (error) {
    // A unique-key race can happen if the same key is submitted concurrently
    // against different currency wallets. Resolve it after the losing
    // transaction has rolled back, without reserving funds a second time.
    if (error.name === 'SequelizeUniqueConstraintError' || error.original?.code === '23505') {
      const existing = await PayoutRequest.findOne({ where: { sellerId, idempotencyKey } });
      if (existing && samePayoutRequest(existing, {
        sellerId, currency: normalizedCurrency, amount: normalizedAmount, sellerNote: sellerNote || null
      })) return { payout: existing, replayed: true };
      throw Object.assign(new Error('Idempotency key was already used for a different payout request.'), { status: 409 });
    }
    throw error;
  }
}

async function allocatePaidOrder({ order, items }, transaction) {
  for (const item of items) {
    const sellerWallet = await getOrCreateWallet({ sellerId: item.sellerId, currency: item.currency }, transaction);
    const platformWallet = await getOrCreateWallet({ ownerType: 'PLATFORM', currency: item.currency }, transaction);
    await postEntry({
      wallet: sellerWallet, entryType: 'SALE_EARNING', bucket: 'PENDING', direction: 'CREDIT',
      amount: item.sellerAmount, currency: item.currency,
      idempotencyKey: `order-item:${item.id}:seller-earning`, orderId: order.id, orderItemId: item.id,
      description: `Seller proceeds for order ${order.orderNumber}`
    }, transaction);
    if (cents(item.commissionAmount) > 0n) {
      await postEntry({
        wallet: platformWallet, entryType: 'PLATFORM_COMMISSION', bucket: 'PENDING', direction: 'CREDIT',
        amount: item.commissionAmount, currency: item.currency,
        idempotencyKey: `order-item:${item.id}:platform-commission`, orderId: order.id, orderItemId: item.id,
        description: `Platform commission for order ${order.orderNumber}`
      }, transaction);
    }
  }
}

module.exports = { cents, money, getOrCreateWallet, postEntry, moveBalance, allocatePaidOrder, canTransitionPayout, samePayoutRequest, createPayoutRequest };
