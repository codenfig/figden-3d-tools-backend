const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const app = express();
app.disable('x-powered-by');
app.use(helmet());
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:4200').split(',').map(v => v.trim());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
app.use('/api/auth', require('./modules/auth/auth.routes'));
app.use('/api/users', require('./modules/users/user.routes'));
app.use('/api/sellers', require('./modules/sellers/seller.routes'));
app.use('/api/catalog', require('./modules/catalog/catalog.routes'));
app.use('/api/storage', require('./modules/storage/storage.routes'));
app.use('/api/commerce', require('./modules/commerce/commerce.routes'));
app.use('/api/payments', require('./modules/payments/payment.routes'));
app.use('/api/finance', require('./modules/finance/finance.routes'));
app.get('/api/health', (_req, res) => res.json({ success: true, application: process.env.APP_NAME || 'Figden 3D Tools', message: 'API is running', timestamp: new Date().toISOString() }));
app.get('/api/health/db', async (_req, res) => {
  try { await require('./config/database').authenticate(); res.json({ success: true, message: 'PostgreSQL connection successful' }); }
  catch (_error) { res.status(503).json({ success: false, message: 'Database connection unavailable' }); }
});
app.use((req, res) => res.status(404).json({ success: false, message: 'API endpoint not found', path: req.originalUrl }));
app.use((err, _req, res, _next) => { const status = Number.isInteger(err.status) ? err.status : 500; res.status(status).json({ success: false, message: status >= 500 ? 'Internal server error' : err.message }); });
module.exports = app;
