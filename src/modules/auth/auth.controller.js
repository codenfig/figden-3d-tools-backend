const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { Op } = require('sequelize');
const User = require('../users/user.model');
const RefreshToken = require('./refresh-token.model');
const { hashToken, getJwtConfig } = require('./auth.utils');

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(72)
});
const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72)
});
const refreshSchema = z.object({ refreshToken: z.string().min(20) });

function issueTokens(user) {
  const { accessSecret, refreshSecret } = getJwtConfig();
  const accessToken = jwt.sign({ role: user.role }, accessSecret, {
    subject: user.id, expiresIn: process.env.ACCESS_TOKEN_TTL || '15m', algorithm: 'HS256'
  });
  const refreshToken = jwt.sign({ type: 'refresh' }, refreshSecret, {
    subject: user.id, expiresIn: process.env.REFRESH_TOKEN_TTL || '7d', algorithm: 'HS256'
  });
  return { accessToken, refreshToken };
}

function publicUser(user) {
  return { id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status };
}

async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid registration details.', errors: parsed.error.flatten() });
  const email = parsed.data.email.toLowerCase();
  const existing = await User.findOne({ where: { email }, attributes: ['id'] });
  if (existing) return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const user = await User.create({ fullName: parsed.data.fullName, email, passwordHash, role: 'CUSTOMER', status: 'ACTIVE' });
    const tokens = issueTokens(user);
    const decoded = jwt.decode(tokens.refreshToken);
    await RefreshToken.create({ userId: user.id, tokenHash: hashToken(tokens.refreshToken), expiresAt: new Date(decoded.exp * 1000) });
    return res.status(201).json({ success: true, message: 'Account created.', data: { user: publicUser(user), ...tokens } });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    throw error;
  }
}

async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid login details.' });
  const user = await User.findOne({ where: { email: parsed.data.email.toLowerCase() } });
  const passwordMatches = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!user || !passwordMatches) return res.status(401).json({ success: false, message: 'Email or password is incorrect.' });
  if (user.status !== 'ACTIVE') return res.status(403).json({ success: false, message: 'Your account is not active.' });
  const tokens = issueTokens(user);
  const decoded = jwt.decode(tokens.refreshToken);
  await user.update({ lastLoginAt: new Date() });
  await RefreshToken.create({ userId: user.id, tokenHash: hashToken(tokens.refreshToken), expiresAt: new Date(decoded.exp * 1000) });
  return res.json({ success: true, data: { user: publicUser(user), ...tokens } });
}

async function refresh(req, res) {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'A valid refresh token is required.' });
  const { refreshSecret } = getJwtConfig();
  let payload;
  try { payload = jwt.verify(parsed.data.refreshToken, refreshSecret, { algorithms: ['HS256'] }); }
  catch (_error) { return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' }); }
  if (payload.type !== 'refresh') return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
  const oldHash = hashToken(parsed.data.refreshToken);
  const record = await RefreshToken.findOne({ where: { tokenHash: oldHash, userId: payload.sub, revokedAt: null } });
  if (!record || record.expiresAt <= new Date()) return res.status(401).json({ success: false, message: 'Refresh token has expired or was revoked.' });
  const user = await User.findByPk(payload.sub);
  if (!user || user.status !== 'ACTIVE') return res.status(401).json({ success: false, message: 'Account is unavailable.' });
  const tokens = issueTokens(user);
  const decoded = jwt.decode(tokens.refreshToken);
  await RefreshToken.sequelize.transaction(async transaction => {
    const [updated] = await RefreshToken.update({ revokedAt: new Date() }, {
      where: { id: record.id, revokedAt: null }, transaction
    });
    if (updated !== 1) throw new Error('Refresh token has already been used.');
    await RefreshToken.create({
      userId: user.id, tokenHash: hashToken(tokens.refreshToken), expiresAt: new Date(decoded.exp * 1000), transaction
    }, { transaction });
  });
  return res.json({ success: true, data: { user: publicUser(user), ...tokens } });
}

async function logout(req, res) {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'A valid refresh token is required.' });
  await RefreshToken.update({ revokedAt: new Date() }, {
    where: { userId: req.user.id, tokenHash: hashToken(parsed.data.refreshToken), revokedAt: null }
  });
  return res.json({ success: true, message: 'Session signed out.' });
}

async function me(req, res) {
  return res.json({ success: true, data: { user: publicUser(req.user) } });
}

module.exports = { register, login, refresh, logout, me };
