const { z } = require('zod');
const { Transaction } = require('sequelize');
const sequelize = require('../../config/database');
const SellerProfile = require('../sellers/seller.model');
const { SellerWallet, LedgerEntry, PayoutRequest } = require('./finance.models');
const finance = require('./finance.service');

async function sellerProfile(userId) {
  return SellerProfile.findOne({ where: { userId, status: 'APPROVED' } });
}

async function getWallet(req, res) {
  const seller = await sellerProfile(req.user.id);
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  const wallets = await SellerWallet.findAll({ where: { ownerType: 'SELLER', sellerId: seller.id }, order: [['currency', 'ASC']] });
  return res.json({ success: true, data: { wallets } });
}

async function listLedger(req, res) {
  const seller = await sellerProfile(req.user.id);
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
  const { count, rows } = await LedgerEntry.findAndCountAll({
    include: [{ model: SellerWallet, required: true, where: { ownerType: 'SELLER', sellerId: seller.id }, attributes: [] }],
    order: [['createdAt', 'DESC']], limit, offset: (page - 1) * limit
  });
  return res.json({ success: true, data: { entries: rows, pagination: { page, limit, total: count, pages: Math.ceil(count / limit) } } });
}

async function requestPayout(req, res) {
  const parsed = z.object({
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    currency: z.string().length(3).transform(v => v.toUpperCase()),
    note: z.string().trim().max(500).optional()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Provide a valid amount and three-letter currency code.' });
  if (finance.cents(parsed.data.amount) <= 0n) return res.status(400).json({ success: false, message: 'Payout amount must be greater than zero.' });
  const seller = await sellerProfile(req.user.id);
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  try {
    const payout = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
      const wallet = await SellerWallet.findOne({
        where: { ownerType: 'SELLER', sellerId: seller.id, currency: parsed.data.currency },
        transaction, lock: transaction.LOCK.UPDATE
      });
      if (!wallet) throw Object.assign(new Error('No wallet exists for this currency.'), { status: 409 });
      const amount = finance.money(finance.cents(parsed.data.amount));
      const request = await PayoutRequest.create({
        sellerId: seller.id, walletId: wallet.id, amount, currency: wallet.currency,
        status: 'REQUESTED', sellerNote: parsed.data.note || null
      }, { transaction });
      await finance.moveBalance({
        wallet, from: 'AVAILABLE', to: 'RESERVED', amount, key: `payout:${request.id}:reserve`,
        entryType: 'PAYOUT_RESERVED', payoutRequestId: request.id, description: 'Seller payout request reserved'
      }, transaction);
      return request;
    });
    return res.status(201).json({ success: true, message: 'Payout request submitted. Funds are reserved pending review.', data: { payoutRequest: payout } });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    if (error.name === 'SequelizeSerializationError' || error.original?.code === '40001') return res.status(409).json({ success: false, message: 'Wallet changed during the request. Please try again.' });
    if (error.message?.includes('Insufficient')) return res.status(409).json({ success: false, message: 'Insufficient available balance.' });
    throw error;
  }
}

async function listSellerPayouts(req, res) {
  const seller = await sellerProfile(req.user.id);
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  const requests = await PayoutRequest.findAll({ where: { sellerId: seller.id }, order: [['createdAt', 'DESC']], limit: 100 });
  return res.json({ success: true, data: { payoutRequests: requests } });
}

async function listAdminPayouts(req, res) {
  const status = req.query.status;
  const where = status ? { status } : {};
  const requests = await PayoutRequest.findAll({ where, order: [['createdAt', 'ASC']], limit: 200 });
  return res.json({ success: true, data: { payoutRequests: requests } });
}

async function reviewPayout(req, res) {
  const parsed = z.object({
    status: z.enum(['APPROVED', 'PAID', 'FAILED', 'CANCELLED']),
    note: z.string().trim().max(1000).optional(),
    externalReference: z.string().trim().max(160).optional()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'A valid payout status is required.' });
  try {
    const payout = await sequelize.transaction(async transaction => {
      const request = await PayoutRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!request) return null;
      const wallet = await SellerWallet.findByPk(request.walletId, { transaction, lock: transaction.LOCK.UPDATE });
      const next = parsed.data.status;
      const allowed = request.status === 'REQUESTED' ? ['APPROVED', 'CANCELLED'] : request.status === 'APPROVED' ? ['PAID', 'FAILED', 'CANCELLED'] : [];
      if (!allowed.includes(next)) throw Object.assign(new Error(`Cannot change payout from ${request.status} to ${next}.`), { status: 409 });
      if (next === 'PAID') {
        if (!parsed.data.externalReference) throw Object.assign(new Error('An external payment reference is required when marking a payout paid.'), { status: 400 });
        await finance.moveBalance({ wallet, from: 'RESERVED', to: 'PAID_OUT', amount: request.amount, key: `payout:${request.id}:paid`, entryType: 'PAYOUT_PAID', payoutRequestId: request.id, description: 'Payout recorded as paid', metadata: { externalReference: parsed.data.externalReference } }, transaction);
      } else if (next === 'FAILED' || next === 'CANCELLED') {
        await finance.moveBalance({ wallet, from: 'RESERVED', to: 'AVAILABLE', amount: request.amount, key: `payout:${request.id}:release`, entryType: next === 'FAILED' ? 'PAYOUT_FAILED_RELEASE' : 'PAYOUT_CANCELLED_RELEASE', payoutRequestId: request.id, description: 'Reserved payout funds returned to available balance' }, transaction);
      }
      await request.update({
        status: next, adminNote: parsed.data.note || null, externalReference: parsed.data.externalReference || null,
        reviewedBy: req.user.id, reviewedAt: new Date(), ...(next === 'PAID' ? { paidAt: new Date() } : {})
      }, { transaction });
      return request;
    });
    if (!payout) return res.status(404).json({ success: false, message: 'Payout request not found.' });
    return res.json({ success: true, data: { payoutRequest: payout } });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    throw error;
  }
}

async function releasePending(req, res) {
  const parsed = z.object({
    sellerId: z.string().uuid(), currency: z.string().length(3).transform(v => v.toUpperCase()),
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/), reason: z.string().trim().min(5).max(500),
    idempotencyKey: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Provide sellerId, currency, amount, reason and a unique idempotencyKey.' });
  if (finance.cents(parsed.data.amount) <= 0n) return res.status(400).json({ success: false, message: 'Release amount must be greater than zero.' });
  try {
    const result = await sequelize.transaction(async transaction => {
      const wallet = await SellerWallet.findOne({
        where: { ownerType: 'SELLER', sellerId: parsed.data.sellerId, currency: parsed.data.currency },
        transaction, lock: transaction.LOCK.UPDATE
      });
      if (!wallet) return null;
      const key = `admin-release:${req.user.id}:${parsed.data.idempotencyKey}`;
      await finance.moveBalance({ wallet, from: 'PENDING', to: 'AVAILABLE', amount: parsed.data.amount, key, entryType: 'EARNINGS_RELEASED', description: parsed.data.reason, metadata: { releasedBy: req.user.id } }, transaction);
      return wallet;
    });
    if (!result) return res.status(404).json({ success: false, message: 'Seller wallet not found.' });
    return res.json({ success: true, message: 'Pending funds released to available balance.', data: { wallet: result } });
  } catch (error) {
    if (error.message?.includes('Insufficient')) return res.status(409).json({ success: false, message: 'Insufficient pending balance.' });
    throw error;
  }
}

module.exports = { getWallet, listLedger, requestPayout, listSellerPayouts, listAdminPayouts, reviewPayout, releasePending };
