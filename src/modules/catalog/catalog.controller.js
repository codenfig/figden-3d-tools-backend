const { z } = require('zod');
const { Op } = require('sequelize');
const crypto = require('crypto');
const Category = require('./category.model');
const Product = require('./product.model');
const ProductFile = require('./product-file.model');
const SellerProfile = require('../sellers/seller.model');

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const productSchema = z.object({
  name: z.string().trim().min(3).max(160),
  categoryId: z.string().uuid(),
  shortDescription: z.string().trim().min(10).max(300),
  description: z.string().trim().min(20).max(20000),
  productType: z.enum(['BLENDER_ADDON', 'SCRIPT', 'THREE_D_MODEL', 'MATERIAL', 'TEXTURE', 'ANIMATION', 'OTHER']),
  priceAmount: z.coerce.number().min(0).max(9999999999.99),
  currency: z.enum(['USD', 'TZS']).default('USD')
}).strict();

async function listCategories(_req, res) {
  const categories = await Category.findAll({ where: { isActive: true }, order: [['name', 'ASC']] });
  return res.json({ success: true, data: { categories } });
}
async function createCategory(req, res) {
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    parentId: z.string().uuid().optional()
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid category.', errors: parsed.error.flatten() });
  if (parsed.data.parentId && !(await Category.findByPk(parsed.data.parentId))) return res.status(400).json({ success: false, message: 'Parent category not found.' });
  const category = await Category.create({ ...parsed.data, slug: slugify(parsed.data.name) });
  return res.status(201).json({ success: true, data: { category } });
}
async function listProducts(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { status: 'PUBLISHED' };
  if (req.query.categoryId) where.categoryId = req.query.categoryId;
  if (req.query.productType) where.productType = req.query.productType;
  if (req.query.q) where.name = { [Op.iLike]: '%' + String(req.query.q).slice(0, 80) + '%' };
  const { count, rows } = await Product.findAndCountAll({
    where, attributes: ['id', 'name', 'slug', 'shortDescription', 'productType', 'priceAmount', 'currency', 'publishedAt'],
    include: [{ model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
      { model: SellerProfile, as: 'seller', attributes: ['id', 'displayName', 'slug'] }],
    order: [['publishedAt', 'DESC']], limit, offset: (page - 1) * limit
  });
  return res.json({ success: true, data: { products: rows, pagination: { page, limit, total: count, pages: Math.ceil(count / limit) } } });
}
async function getProduct(req, res) {
  const product = await Product.findOne({
    where: { slug: req.params.slug, status: 'PUBLISHED' },
    include: [{ model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
      { model: SellerProfile, as: 'seller', attributes: ['id', 'displayName', 'slug'] }]
  });
  if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
  return res.json({ success: true, data: { product } });
}
async function createProduct(req, res) {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid product details.', errors: parsed.error.flatten() });
  const seller = await SellerProfile.findOne({ where: { userId: req.user.id, status: 'APPROVED' } });
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  const category = await Category.findOne({ where: { id: parsed.data.categoryId, isActive: true } });
  if (!category) return res.status(400).json({ success: false, message: 'Select an active category.' });
  const slug = slugify(parsed.data.name) + '-' + crypto.randomBytes(4).toString('hex');
  const product = await Product.create({ ...parsed.data, sellerId: seller.id, slug, status: 'DRAFT' });
  return res.status(201).json({ success: true, message: 'Product draft created.', data: { product } });
}
async function listMine(req, res) {
  const seller = await SellerProfile.findOne({ where: { userId: req.user.id } });
  if (!seller) return res.status(404).json({ success: false, message: 'Seller profile not found.' });
  const products = await Product.findAll({ where: { sellerId: seller.id }, order: [['createdAt', 'DESC']], limit: 100 });
  return res.json({ success: true, data: { products } });
}
async function submitForReview(req, res) {
  const seller = await SellerProfile.findOne({ where: { userId: req.user.id, status: 'APPROVED' } });
  if (!seller) return res.status(403).json({ success: false, message: 'An approved seller account is required.' });
  const product = await Product.findOne({ where: { id: req.params.id, sellerId: seller.id } });
  if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
  if (!['DRAFT', 'REJECTED'].includes(product.status)) return res.status(409).json({ success: false, message: 'Only draft or rejected products can be submitted.' });
  const mainFile = await ProductFile.findOne({ where: { productId: product.id, fileRole: 'MAIN', status: 'AVAILABLE' } });
  if (!mainFile) return res.status(400).json({ success: false, message: 'Upload and verify a MAIN product file before submitting for review.' });
  await product.update({ status: 'PENDING_REVIEW', rejectionReason: null });
  return res.json({ success: true, message: 'Product submitted for review.', data: { product } });
}
async function reviewProduct(req, res) {
  const schema = z.object({ decision: z.enum(['PUBLISHED', 'REJECTED']), reason: z.string().trim().max(1000).optional() }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid product review decision.' });
  const product = await Product.findByPk(req.params.id);
  if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
  if (product.status !== 'PENDING_REVIEW') return res.status(409).json({ success: false, message: 'Product is not awaiting review.' });
  await product.update({
    status: parsed.data.decision,
    rejectionReason: parsed.data.decision === 'REJECTED' ? (parsed.data.reason || 'Please revise and resubmit.') : null,
    publishedAt: parsed.data.decision === 'PUBLISHED' ? new Date() : null
  });
  return res.json({ success: true, message: 'Product review completed.', data: { product } });
}
module.exports = { listCategories, createCategory, listProducts, getProduct, createProduct, listMine, submitForReview, reviewProduct };
