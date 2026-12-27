const { z } = require('zod');
const crypto = require('crypto');
const { Op, Transaction } = require('sequelize');
const sequelize = require('../../config/database');
const Product = require('../catalog/product.model');
const SellerProfile = require('../sellers/seller.model');
const { Cart, CartItem, Order, OrderItem } = require('./commerce.models');

const COMMISSION_RATE = 20;
const toCents = value => {
  const text = String(value);
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) throw new Error('Invalid product price stored in catalogue.');
  const [whole, fraction = ''] = text.split('.');
  return (BigInt(whole) * 100n) + BigInt((fraction + '00').slice(0, 2));
};
const money = cents => (Number(cents) / 100).toFixed(2);

async function getOrCreateCart(userId, transaction) {
  let cart = await Cart.findOne({ where: { userId, status: 'ACTIVE' }, transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  if (!cart) {
    try { cart = await Cart.create({ userId, status: 'ACTIVE' }, { transaction }); }
    catch (error) {
      if (error.name !== 'SequelizeUniqueConstraintError') throw error;
      cart = await Cart.findOne({ where: { userId, status: 'ACTIVE' }, transaction });
    }
  }
  return cart;
}

async function getCart(req, res) {
  const cart = await getOrCreateCart(req.user.id);
  const items = await CartItem.findAll({
    where: { cartId: cart.id },
    include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'slug', 'priceAmount', 'currency', 'status'] }]
  });
  return res.json({ success: true, data: { cart: { id: cart.id, status: cart.status, items } } });
}

async function addCartItem(req, res) {
  const parsed = z.object({ productId: z.string().uuid() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'A valid productId is required.' });
  const product = await Product.findOne({ where: { id: parsed.data.productId, status: 'PUBLISHED' } });
  if (!product) return res.status(404).json({ success: false, message: 'Published product not found.' });
  const seller = await SellerProfile.findByPk(product.sellerId);
  if (!seller || seller.status !== 'APPROVED') return res.status(409).json({ success: false, message: 'This product is not currently available.' });
  const cart = await getOrCreateCart(req.user.id);
  try {
    const [item, created] = await CartItem.findOrCreate({ where: { cartId: cart.id, productId: product.id }, defaults: { cartId: cart.id, productId: product.id } });
    return res.status(created ? 201 : 200).json({ success: true, message: created ? 'Product added to cart.' : 'Product is already in your cart.', data: { item } });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(200).json({ success: true, message: 'Product is already in your cart.' });
    throw error;
  }
}

async function removeCartItem(req, res) {
  const cart = await Cart.findOne({ where: { userId: req.user.id, status: 'ACTIVE' } });
  if (!cart) return res.status(404).json({ success: false, message: 'Active cart not found.' });
  const deleted = await CartItem.destroy({ where: { id: req.params.itemId, cartId: cart.id } });
  if (!deleted) return res.status(404).json({ success: false, message: 'Cart item not found.' });
  return res.json({ success: true, message: 'Product removed from cart.' });
}

async function checkout(req, res) {
  try {
    const result = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
      const cart = await Cart.findOne({ where: { userId: req.user.id, status: 'ACTIVE' }, transaction, lock: transaction.LOCK.UPDATE });
      if (!cart) return { error: 'Your cart is empty.', status: 400 };
      const cartItems = await CartItem.findAll({ where: { cartId: cart.id }, transaction, lock: transaction.LOCK.UPDATE });
      if (!cartItems.length) return { error: 'Your cart is empty.', status: 400 };
      const productIds = cartItems.map(item => item.productId);
      const products = await Product.findAll({ where: { id: { [Op.in]: productIds }, status: 'PUBLISHED' }, transaction, lock: transaction.LOCK.UPDATE });
      if (products.length !== cartItems.length) return { error: 'One or more products are no longer available. Update your cart and try again.', status: 409 };
      const sellers = await SellerProfile.findAll({ where: { id: { [Op.in]: products.map(p => p.sellerId) }, status: 'APPROVED' }, transaction });
      const sellerIds = new Set(sellers.map(s => s.id));
      if (products.some(p => !sellerIds.has(p.sellerId))) return { error: 'A seller is no longer approved to sell.', status: 409 };
      const currencies = new Set(products.map(p => p.currency));
      if (currencies.size !== 1) return { error: 'All items in one checkout must use the same currency. Remove products in another currency and check out separately.', status: 409 };
      let subtotal = 0n, commissionTotal = 0n;
      const snapshots = products.map(product => {
        const price = toCents(product.priceAmount);
        const commission = (price * BigInt(COMMISSION_RATE) + 50n) / 100n;
        const sellerAmount = price - commission;
        subtotal += price; commissionTotal += commission;
        return { productId: product.id, sellerId: product.sellerId, productName: product.name, productSlug: product.slug, unitPrice: money(price), currency: product.currency, commissionRate: COMMISSION_RATE.toFixed(2), commissionAmount: money(commission), sellerAmount: money(sellerAmount) };
      });
      const order = await Order.create({
        userId: req.user.id, orderNumber: 'FG-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase(),
        status: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', currency: [...currencies][0],
        subtotalAmount: money(subtotal), commissionAmount: money(commissionTotal), totalAmount: money(subtotal)
      }, { transaction });
      await OrderItem.bulkCreate(snapshots.map(item => ({ ...item, orderId: order.id })), { transaction });
      await cart.update({ status: 'CHECKED_OUT' }, { transaction });
      return { order };
    });
    if (result.error) return res.status(result.status).json({ success: false, message: result.error });
    return res.status(201).json({ success: true, message: 'Order created. Payment has not been collected.', data: { order: result.order } });
  } catch (error) {
    if (error.name === 'SequelizeSerializationError' || error.original?.code === '40001') {
      return res.status(409).json({ success: false, message: 'Your cart changed during checkout. Please try again.' });
    }
    throw error;
  }
}

async function listOrders(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const { count, rows } = await Order.findAndCountAll({
    where: { userId: req.user.id }, include: [{ model: OrderItem, as: 'items' }],
    order: [['createdAt', 'DESC']], limit, offset: (page - 1) * limit, distinct: true
  });
  return res.json({ success: true, data: { orders: rows, pagination: { page, limit, total: count, pages: Math.ceil(count / limit) } } });
}

module.exports = { getCart, addCartItem, removeCartItem, checkout, listOrders };
