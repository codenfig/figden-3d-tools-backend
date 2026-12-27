const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const controller = require('./auth.controller');
const { authenticate } = require('./auth.middleware');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please try again later.' }
});
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { success: false, message: 'Too many registration attempts. Please try again later.' }
});

router.post('/register', registerLimiter, controller.register);
router.post('/login', loginLimiter, controller.login);
router.post('/refresh', loginLimiter, controller.refresh);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);

module.exports = router;
