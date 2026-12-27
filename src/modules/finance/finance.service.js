const { Op } = require('sequelize');
const sequelize = require('../../config/database');
const { SellerWallet, LedgerEntry } = require('./finance.models');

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

async function getOrCreateWallet({ sellerId = null, currency, ownerType = 'SELLER' }, transaction) {
  let wallet = await SellerWallet.findOne({
    where: ownerType === 'PLATFORM' ? { ownerType, sellerId: null, currency } : { ownerType, sellerId, currency },
    transaction, lock: transaction?.LOCK.UPDATE
  });
  if (!wallet) {
    try {
      wallet = await SellerWallet.create({ ownerType, sellerId, currency }, { transaction });
    } catch (error) {
      if (error.name !== 'SequelizeUniqueConstraintError') throw error;
      wallet = await SellerWallet.findOne({
        where: ownerType === 'PLATFORM' ? { ownerType, sellerId: null, currency } : { ownerType, sellerId, currency },
        transaction, lock: transaction?.LOCK.UPDATE
      });
    }
  }
  return wallet;
}

async function postEntry({ wallet, entryType, bucket, direction, amount, currency, idempotencyKey, orderId = null, orderItemId = null, payoutRequestId = null, description, metadata = null }, transaction) {
  const value = cents(amount);
  if (value <= 0n) throw new Error('Ledger amount must be positive.');
  const existing = await LedgerEntry.findOne({ where: { idempotencyKey }, transaction });
  if (existing) return existing;
  const column = columnFor(bucket);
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
  const value = money(cents(amount));
  await postEntry({ wallet, entryType, bucket: from, direction: 'DEBIT', amount: value, currency: wallet.currency, idempotencyKey: `${key}:debit`, description, payoutRequestId, metadata }, transaction);
  await postEntry({ wallet, entryType, bucket: to, direction: 'CREDIT', amount: value, currency: wallet.currency, idempotencyKey: `${key}:credit`, description, payoutRequestId, metadata }, transaction);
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
    await postEntry({
      wallet: platformWallet, entryType: 'PLATFORM_COMMISSION', bucket: 'PENDING', direction: 'CREDIT',
      amount: item.commissionAmount, currency: item.currency,
      idempotencyKey: `order-item:${item.id}:platform-commission`, orderId: order.id, orderItemId: item.id,
      description: `Platform commission for order ${order.orderNumber}`
    }, transaction);
  }
}

module.exports = { cents, money, getOrCreateWallet, postEntry, moveBalance, allocatePaidOrder };
