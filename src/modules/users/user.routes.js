const router = require('express').Router();
const controller = require('./user.controller');
const { authenticate, authorize } = require('../auth/auth.middleware');
router.use(authenticate);
router.get('/me', controller.getProfile);
router.patch('/me', controller.updateProfile);
router.get('/', authorize('ADMIN', 'SUPER_ADMIN'), controller.listUsers);
module.exports = router;
