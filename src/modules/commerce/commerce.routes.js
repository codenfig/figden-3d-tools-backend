const router = require('express').Router();
const controller = require('./commerce.controller');
const { authenticate } = require('../auth/auth.middleware');

router.use(authenticate);
router.get('/cart', controller.getCart);
router.post('/cart/items', controller.addCartItem);
router.delete('/cart/items/:itemId', controller.removeCartItem);
router.post('/checkout', controller.checkout);
router.get('/orders', controller.listOrders);

module.exports = router;
