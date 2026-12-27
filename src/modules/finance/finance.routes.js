const router = require('express').Router();
const controller = require('./finance.controller');
const { authenticate, authorize } = require('../auth/auth.middleware');

router.use(authenticate);
router.get('/seller/wallet', controller.getWallet);
router.get('/seller/ledger', controller.listLedger);
router.post('/seller/payout-requests', controller.requestPayout);
router.get('/seller/payout-requests', controller.listSellerPayouts);
router.get('/admin/payout-requests', authorize('ADMIN', 'SUPER_ADMIN'), controller.listAdminPayouts);
router.patch('/admin/payout-requests/:id', authorize('ADMIN', 'SUPER_ADMIN'), controller.reviewPayout);
router.post('/admin/release-pending', authorize('ADMIN', 'SUPER_ADMIN'), controller.releasePending);

module.exports = router;
