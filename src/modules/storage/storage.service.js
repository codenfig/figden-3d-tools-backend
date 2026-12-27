const crypto = require('crypto');
const path = require('path');
const { HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { createStorageClient, getStorageConfig } = require('../../config/object-storage');

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  '.zip', '.blend', '.py', '.glb', '.gltf', '.fbx', '.obj', '.mtl', '.stl',
  '.abc', '.usd', '.usda', '.usdc', '.usdz', '.png', '.jpg', '.jpeg',
  '.webp', '.tif', '.tiff', '.exr', '.hdr', '.jpeg', '.pdf', '.txt'
]);
const ALLOWED_MIME_TYPES = new Set([
  'application/zip', 'application/x-zip-compressed', 'application/octet-stream',
  'application/x-blender', 'text/x-python', 'text/plain', 'application/pdf',
  'model/gltf-binary', 'model/gltf+json', 'image/png', 'image/jpeg', 'image/webp',
  'image/tiff', 'image/x-exr', 'application/x-fbx', 'model/obj', 'model/stl'
]);

function validateUpload({ originalName, mimeType, sizeBytes }) {
  const extension = path.extname(originalName || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) throw Object.assign(new Error('This file extension is not supported.'), { status: 400 });
  if (!ALLOWED_MIME_TYPES.has(mimeType)) throw Object.assign(new Error('This MIME type is not supported.'), { status: 400 });
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_SIZE) {
    throw Object.assign(new Error('File size must be between 1 byte and 2 GB.'), { status: 400 });
  }
}

async function createUploadUrl({ productId, fileId, originalName, mimeType }) {
  const config = getStorageConfig();
  const client = createStorageClient();
  const safeName = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
  const key = 'products/' + productId + '/' + fileId + '/' + crypto.randomUUID() + '-' + safeName;
  const post = await createPresignedPost(client, {
    Bucket: config.bucket, Key: key, Expires: 600,
    Fields: { 'Content-Type': mimeType },
    Conditions: [['content-length-range', 1, MAX_FILE_SIZE], ['eq', '$Content-Type', mimeType]]
  });
  return { key, method: 'POST', uploadUrl: post.url, fields: post.fields, expiresInSeconds: 600 };
}

async function inspectObject(key) {
  const config = getStorageConfig();
  const client = createStorageClient();
  return client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
}

async function createDownloadUrl(key, fileName, mimeType) {
  const config = getStorageConfig();
  const client = createStorageClient();
  const command = new GetObjectCommand({
    Bucket: config.bucket, Key: key,
    ResponseContentDisposition: 'attachment; filename="' + fileName.replace(/["\\r\\n]/g, '_') + '"',
    ResponseContentType: mimeType
  });
  return getSignedUrl(client, command, { expiresIn: 120 });
}

module.exports = { MAX_FILE_SIZE, validateUpload, createUploadUrl, inspectObject, createDownloadUrl };
