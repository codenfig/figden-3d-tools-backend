const router = require('express').Router();
const controller = require('./payment.controller');
const { authenticate } = require('../auth/auth.middleware');

router.post('/flutterwave/webhook', controller.webhook);
router.post('/orders/:orderId/checkout', authenticate, controller.createCheckout);
router.get('/orders/:orderId/status', authenticate, controller.getOrderPaymentStatus);

module.exports = router;
