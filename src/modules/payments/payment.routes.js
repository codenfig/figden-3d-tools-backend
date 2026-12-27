const router = require('express').Router();
const controller = require('./payment.controller');
const { authenticate } = require('../auth/auth.middleware');
const rateLimit = require('express-rate-limit');
const paymentStartLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });

router.post('/flutterwave/webhook', controller.webhook);
router.get('/flutterwave/callback', controller.callback);
router.post('/orders/:orderId/checkout', authenticate, paymentStartLimit, controller.createCheckout);
router.get('/orders/:orderId/status', authenticate, controller.getOrderPaymentStatus);

module.exports = router;
