const { z } = require('zod');
const User = require('./user.model');
const profileSchema = z.object({ fullName: z.string().trim().min(2).max(120) }).strict();

async function getProfile(req, res) {
  const user = await User.findByPk(req.user.id, { attributes: ['id', 'fullName', 'email', 'role', 'status', 'createdAt'] });
  return res.json({ success: true, data: { user } });
}
async function updateProfile(req, res) {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid profile details.', errors: parsed.error.flatten() });
  await User.update({ fullName: parsed.data.fullName }, { where: { id: req.user.id } });
  const user = await User.findByPk(req.user.id, { attributes: ['id', 'fullName', 'email', 'role', 'status', 'createdAt'] });
  return res.json({ success: true, data: { user } });
}
async function listUsers(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const { count, rows } = await User.findAndCountAll({
    attributes: ['id', 'fullName', 'email', 'role', 'status', 'createdAt'],
    order: [['createdAt', 'DESC']], limit, offset: (page - 1) * limit
  });
  return res.json({ success: true, data: { users: rows, pagination: { page, limit, total: count, pages: Math.ceil(count / limit) } } });
}
module.exports = { getProfile, updateProfile, listUsers };
