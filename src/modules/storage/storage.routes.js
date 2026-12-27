const router = require('express').Router();
const controller = require('./storage.controller');
const { authenticate } = require('../auth/auth.middleware');

router.use(authenticate);
router.post('/products/:productId/files/upload-url', controller.requestUpload);
router.get('/products/:productId/files', controller.listProductFiles);
router.post('/files/:fileId/complete', controller.completeUpload);
router.get('/files/:fileId/download', controller.downloadFile);

module.exports = router;
