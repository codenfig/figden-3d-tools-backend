const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyWebhookSignature } = require('../src/modules/payments/flutterwave.service');

test('rejects webhook signatures when the configured secret is missing', () => {
  delete process.env.FLW_SECRET_HASH;
  assert.equal(verifyWebhookSignature('anything'), false);
});

test('accepts the exact configured webhook signature', () => {
  process.env.FLW_SECRET_HASH = 'figden-test-webhook-secret';
  assert.equal(verifyWebhookSignature('figden-test-webhook-secret'), true);
});

test('rejects an incorrect webhook signature', () => {
  process.env.FLW_SECRET_HASH = 'figden-test-webhook-secret';
  assert.equal(verifyWebhookSignature('incorrect-secret'), false);
});
