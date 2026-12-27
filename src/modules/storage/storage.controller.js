const { z } = require('zod');
const crypto = require('crypto');
const Product = require('../catalog/product.model');
const ProductFile = require('../catalog/product-file.model');
const SellerProfile = require('../sellers/seller.model');
const { validateUpload, createUploadUrl, inspectObject, createDownloadUrl, MAX_FILE_SIZE } = require('./storage.service');

const uploadSchema = z.object({
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(150),
  sizeBytes: z.number().int().positive().max(MAX_FILE_SIZE),
  fileRole: z.enum(['MAIN', 'UPDATE', 'PREVIEW', 'DOCUMENT']).default('MAIN')
}).strict();

async function sellerProduct(req) {
  const seller = await SellerProfile.findOne({ where: { userId: req.user.id, status: 'APPROVED' } });
  if (!seller) return null;
  const product = await Product.findOne({ where: { id: req.params.productId, sellerId: seller.id } });
  return product ? { seller, product } : null;
}

async function requestUpload(req, res) {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid file details.', errors: parsed.error.flatten() });
  const ownership = await sellerProduct(req);
  if (!ownership) return res.status(403).json({ success: false, message: 'An approved seller must own this product.' });
  if (!['DRAFT', 'REJECTED'].includes(ownership.product.status)) {
    return res.status(409).json({ success: false, message: 'Files can only be changed while the product is a draft or rejected.' });
  }
  try {
    validateUpload(parsed.data);
    const fileId = crypto.randomUUID();
    const upload = await createUploadUrl({
      productId: ownership.product.id, fileId,
      originalName: parsed.data.originalName, mimeType: parsed.data.mimeType
    });
    const file = await ProductFile.create({
      id: fileId, productId: ownership.product.id, uploadedBy: req.user.id,
      fileRole: parsed.data.fileRole, storageKey: upload.key,
      originalName: parsed.data.originalName, mimeType: parsed.data.mimeType,
      sizeBytes: parsed.data.sizeBytes, status: 'PENDING_UPLOAD'
    });
    return res.status(201).json({
      success: true, message: 'Upload URL created. POST the signed form fields and file to object storage, then complete the upload.',
      data: { file: { id: file.id, originalName: file.originalName, fileRole: file.fileRole, status: file.status }, upload }
    });
  } catch (error) {
    return res.status(error.status || 503).json({ success: false, message: error.status ? error.message : 'Object storage is unavailable or not configured.' });
  }
}

async function completeUpload(req, res) {
  const file = await ProductFile.findOne({ where: { id: req.params.fileId, uploadedBy: req.user.id, status: 'PENDING_UPLOAD' } });
  if (!file) return res.status(404).json({ success: false, message: 'Pending upload not found.' });
  const ownership = await SellerProfile.findOne({ where: { userId: req.user.id, status: 'APPROVED' } });
  const product = ownership && await Product.findOne({ where: { id: file.productId, sellerId: ownership.id, status: ['DRAFT', 'REJECTED'] } });
  if (!product) return res.status(403).json({ success: false, message: 'You cannot complete this product upload.' });
  try {
    const object = await inspectObject(file.storageKey);
    if (!object.ContentLength || Number(object.ContentLength) !== Number(file.sizeBytes)) {
      return res.status(400).json({ success: false, message: 'Uploaded object size does not match the declared size.' });
    }
    if (object.ContentType && object.ContentType !== file.mimeType) {
      return res.status(400).json({ success: false, message: 'Uploaded object content type does not match the declared type.' });
    }
    await file.update({ status: 'AVAILABLE', uploadedAt: new Date() });
    return res.json({ success: true, message: 'File upload verified.', data: { file: { id: file.id, status: file.status, sizeBytes: file.sizeBytes } } });
  } catch (_error) {
    return res.status(409).json({ success: false, message: 'The uploaded object could not be verified. Please retry after uploading.' });
  }
}

async function listProductFiles(req, res) {
  const ownership = await sellerProduct(req);
  if (!ownership) return res.status(403).json({ success: false, message: 'You do not own this product.' });
  const files = await ProductFile.findAll({
    where: { productId: ownership.product.id },
    attributes: ['id', 'fileRole', 'originalName', 'mimeType', 'sizeBytes', 'status', 'uploadedAt', 'createdAt'],
    order: [['createdAt', 'DESC']]
  });
  return res.json({ success: true, data: { files } });
}

async function downloadFile(req, res) {
  const file = await ProductFile.findOne({ where: { id: req.params.fileId, status: 'AVAILABLE' } });
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  const product = await Product.findByPk(file.productId);
  if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
  const seller = !isAdmin && await SellerProfile.findOne({ where: { id: product.sellerId, userId: req.user.id, status: 'APPROVED' } });
  if (!isAdmin && !seller) {
    return res.status(403).json({ success: false, message: 'A valid purchase licence is required. Customer downloads will be enabled with checkout and licence management.' });
  }
  try {
    const url = await createDownloadUrl(file.storageKey, file.originalName, file.mimeType);
    return res.json({ success: true, data: { downloadUrl: url, expiresInSeconds: 120 } });
  } catch (_error) {
    return res.status(503).json({ success: false, message: 'Download service is unavailable.' });
  }
}

module.exports = { requestUpload, completeUpload, listProductFiles, downloadFile };
