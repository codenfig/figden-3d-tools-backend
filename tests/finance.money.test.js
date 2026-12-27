const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL ||= 'postgres://figden_test:figden_test@127.0.0.1:5432/figden_test';
const { cents, money } = require('../src/modules/finance/finance.service');

test('converts decimal money to exact integer cents', () => {
  assert.equal(cents('12.34'), 1234n);
  assert.equal(cents('0.05'), 5n);
  assert.equal(cents('100'), 10000n);
});

test('formats integer cents without floating point arithmetic', () => {
  assert.equal(money(1234n), '12.34');
  assert.equal(money(5n), '0.05');
  assert.equal(money(0n), '0.00');
});

test('rejects malformed or over-precision monetary values', () => {
  for (const value of ['-1.00', '1.001', '1,000.00', '1.']) {
    assert.throws(() => cents(value));
  }
});
