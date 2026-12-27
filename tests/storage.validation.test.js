const test = require('node:test');
const assert = require('node:assert/strict');
const { validateUpload, MAX_FILE_SIZE } = require('../src/modules/storage/storage.service');

test('accepts supported Blender archive uploads within the configured limit', () => {
  assert.doesNotThrow(() => validateUpload({
    originalName: 'figden-addon.zip',
    mimeType: 'application/zip',
    sizeBytes: 1024
  }));
});

test('rejects unsupported file extensions', () => {
  assert.throws(() => validateUpload({
    originalName: 'payload.exe',
    mimeType: 'application/octet-stream',
    sizeBytes: 100
  }), /extension is not supported/);
});

test('rejects files larger than the maximum upload size', () => {
  assert.throws(() => validateUpload({
    originalName: 'asset.blend',
    mimeType: 'application/octet-stream',
    sizeBytes: MAX_FILE_SIZE + 1
  }), /between 1 byte and 2 GB/);
});

test('rejects unsupported MIME types', () => {
  assert.throws(() => validateUpload({
    originalName: 'asset.blend',
    mimeType: 'application/x-msdownload',
    sizeBytes: 100
  }), /MIME type is not supported/);
});
