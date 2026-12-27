const router = require('express').Router();
const controller = require('./seller.controller');
const { authenticate, authorize } = require('../auth/auth.middleware');
router.use(authenticate);
router.post('/apply', controller.apply);
router.get('/me', controller.getMine);
router.get('/applications', authorize('ADMIN', 'SUPER_ADMIN'), controller.listApplications);
router.patch('/:id/review', authorize('ADMIN', 'SUPER_ADMIN'), controller.review);
module.exports = router;
