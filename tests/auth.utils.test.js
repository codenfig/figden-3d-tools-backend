const test = require('node:test');
const assert = require('node:assert/strict');
const { hashToken, getJwtConfig } = require('../src/modules/auth/auth.utils');

test('hashToken returns a stable SHA-256 digest without exposing the token', () => {
  const token = 'sample-refresh-token';
  const first = hashToken(token);
  assert.equal(first, hashToken(token));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, token);
});

test('getJwtConfig rejects missing or short secrets', () => {
  const oldAccess = process.env.JWT_ACCESS_SECRET;
  const oldRefresh = process.env.JWT_REFRESH_SECRET;
  delete process.env.JWT_ACCESS_SECRET;
  delete process.env.JWT_REFRESH_SECRET;
  assert.throws(() => getJwtConfig(), /at least 32 characters/);
  process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
  process.env.JWT_REFRESH_SECRET = 'b'.repeat(32);
  assert.deepEqual(getJwtConfig(), { accessSecret: 'a'.repeat(32), refreshSecret: 'b'.repeat(32) });
  if (oldAccess === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = oldAccess;
  if (oldRefresh === undefined) delete process.env.JWT_REFRESH_SECRET;
  else process.env.JWT_REFRESH_SECRET = oldRefresh;
});
