const { z } = require('zod');
const { Op } = require('sequelize');
const SellerProfile = require('./seller.model');
const User = require('../users/user.model');
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const applySchema = z.object({
  displayName: z.string().trim().min(3).max(100),
  bio: z.string().trim().max(3000).optional(),
  countryCode: z.string().trim().length(2).toUpperCase().optional(),
  websiteUrl: z.string().url().max(500).optional()
}).strict();
const reviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
  note: z.string().trim().max(1000).optional()
}).strict();

async function apply(req, res) {
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid seller application.', errors: parsed.error.flatten() });
  const existing = await SellerProfile.findOne({ where: { [Op.or]: [{ userId: req.user.id }, { displayName: parsed.data.displayName }] } });
  if (existing) return res.status(409).json({ success: false, message: 'A seller application or display name already exists.' });
  const baseSlug = slugify(parsed.data.displayName);
  const slug = baseSlug + '-' + req.user.id.slice(0, 8);
  const seller = await SellerProfile.create({
    userId: req.user.id, displayName: parsed.data.displayName, slug,
    bio: parsed.data.bio || null, countryCode: parsed.data.countryCode || null,
    websiteUrl: parsed.data.websiteUrl || null
  });
  return res.status(201).json({ success: true, message: 'Seller application submitted for review.', data: { seller } });
}

async function getMine(req, res) {
  const seller = await SellerProfile.findOne({ where: { userId: req.user.id } });
  return res.json({ success: true, data: { seller } });
}

async function listApplications(req, res) {
  const status = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(req.query.status) ? req.query.status : 'PENDING';
  const sellers = await SellerProfile.findAll({
    where: { status }, include: [{ model: User, as: 'user', attributes: ['id', 'fullName', 'email'] }],
    order: [['createdAt', 'ASC']], limit: 100
  });
  return res.json({ success: true, data: { sellers } });
}

async function review(req, res) {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid review decision.' });
  const seller = await SellerProfile.findByPk(req.params.id);
  if (!seller) return res.status(404).json({ success: false, message: 'Seller application not found.' });
  if (seller.status !== 'PENDING') return res.status(409).json({ success: false, message: 'Only pending applications can be reviewed.' });
  await SellerProfile.sequelize.transaction(async transaction => {
    await seller.update({
      status: parsed.data.decision, reviewedBy: req.user.id, reviewedAt: new Date(),
      reviewNote: parsed.data.note || null
    }, { transaction });
    if (parsed.data.decision === 'APPROVED') {
      await User.update({ role: 'SELLER' }, { where: { id: seller.userId }, transaction });
    }
  });
  return res.json({ success: true, message: 'Seller application reviewed.', data: { seller } });
}

module.exports = { apply, getMine, listApplications, review };
