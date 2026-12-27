const router = require('express').Router();
const controller = require('./catalog.controller');
const { authenticate, authorize } = require('../auth/auth.middleware');

router.get('/categories', controller.listCategories);
router.post('/categories', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), controller.createCategory);
router.get('/products', controller.listProducts);
router.get('/products/:slug', controller.getProduct);
router.post('/products', authenticate, controller.createProduct);
router.get('/seller/products', authenticate, controller.listMine);
router.post('/seller/products/:id/submit', authenticate, controller.submitForReview);
router.patch('/admin/products/:id/review', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), controller.reviewProduct);

module.exports = router;
