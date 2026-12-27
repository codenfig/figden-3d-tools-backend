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


const { SellerWallet, LedgerEntry } = require('../src/modules/finance/finance.models');
const { getOrCreateWallet, postEntry, moveBalance } = require('../src/modules/finance/finance.service');

test('getOrCreateWallet persists then explicitly locks the wallet row', async () => {
  const originalFindOrCreate = SellerWallet.findOrCreate;
  const originalFindOne = SellerWallet.findOne;
  const transaction = { LOCK: { UPDATE: 'UPDATE_LOCK' } };
  const wallet = { id: 'wallet-1' };
  let findOneOptions;
  try {
    SellerWallet.findOrCreate = async options => {
      assert.equal(options.where.currency, 'USD');
      assert.equal(options.where.sellerId, 'seller-1');
      assert.equal(options.transaction, transaction);
      return [wallet, true];
    };
    SellerWallet.findOne = async options => {
      findOneOptions = options;
      return wallet;
    };
    const result = await getOrCreateWallet({ sellerId: 'seller-1', currency: 'usd' }, transaction);
    assert.equal(result, wallet);
    assert.equal(findOneOptions.lock, 'UPDATE_LOCK');
    assert.equal(findOneOptions.transaction, transaction);
  } finally {
    SellerWallet.findOrCreate = originalFindOrCreate;
    SellerWallet.findOne = originalFindOne;
  }
});

test('getOrCreateWallet rejects invalid owner and currency combinations', async () => {
  await assert.rejects(() => getOrCreateWallet({ currency: 'US', sellerId: 'seller-1' }), /Invalid wallet currency/);
  await assert.rejects(() => getOrCreateWallet({ currency: 'USD' }), /seller ID is required/);
  await assert.rejects(() => getOrCreateWallet({ currency: 'USD', ownerType: 'PLATFORM', sellerId: 'seller-1' }), /cannot have a seller ID/);
});

test('postEntry treats an identical idempotency retry as a no-op', async () => {
  const originalFindOne = LedgerEntry.findOne;
  const originalCreate = LedgerEntry.create;
  const existing = {
    walletId: 'wallet-1', entryType: 'SALE_EARNING', bucket: 'PENDING',
    direction: 'CREDIT', amount: '10.00', currency: 'USD'
  };
  let creates = 0;
  try {
    LedgerEntry.findOne = async () => existing;
    LedgerEntry.create = async () => { creates++; };
    const result = await postEntry({
      wallet: { id: 'wallet-1' }, entryType: 'SALE_EARNING', bucket: 'PENDING',
      direction: 'CREDIT', amount: '10.00', currency: 'USD', idempotencyKey: 'sale:1'
    }, {});
    assert.equal(result, existing);
    assert.equal(creates, 0);
  } finally {
    LedgerEntry.findOne = originalFindOne;
    LedgerEntry.create = originalCreate;
  }
});

test('postEntry rejects reuse of an idempotency key for a different posting', async () => {
  const originalFindOne = LedgerEntry.findOne;
  try {
    LedgerEntry.findOne = async () => ({
      walletId: 'wallet-1', entryType: 'SALE_EARNING', bucket: 'PENDING',
      direction: 'CREDIT', amount: '10.00', currency: 'USD'
    });
    await assert.rejects(() => postEntry({
      wallet: { id: 'wallet-2' }, entryType: 'SALE_EARNING', bucket: 'PENDING',
      direction: 'CREDIT', amount: '10.00', currency: 'USD', idempotencyKey: 'sale:1'
    }, {}), error => error.status === 409);
  } finally {
    LedgerEntry.findOne = originalFindOne;
  }
});

test('postEntry refuses a debit that would make a wallet bucket negative', async () => {
  const originalFindOne = LedgerEntry.findOne;
  let updated = false;
  try {
    LedgerEntry.findOne = async () => null;
    await assert.rejects(() => postEntry({
      wallet: { id: 'wallet-1', availableBalance: '5.00', update: async () => { updated = true; } },
      entryType: 'PAYOUT_RESERVED', bucket: 'AVAILABLE', direction: 'DEBIT',
      amount: '6.00', currency: 'USD', idempotencyKey: 'payout:1:debit'
    }, {}), /Insufficient available balance/);
    assert.equal(updated, false);
  } finally {
    LedgerEntry.findOne = originalFindOne;
  }
});

test('moveBalance creates paired debit and credit ledger postings', async () => {
  const originalFindOne = LedgerEntry.findOne;
  const originalCreate = LedgerEntry.create;
  const originalUpdate = Object.getPrototypeOf({});
  const calls = [];
  const wallet = {
    id: 'wallet-1', currency: 'USD', availableBalance: '20.00', reservedBalance: '0.00',
    update: async values => {
      Object.assign(wallet, values);
      calls.push(values);
    }
  };
  try {
    LedgerEntry.findOne = async () => null;
    LedgerEntry.create = async values => { calls.push(values); return values; };
    await moveBalance({ wallet, from: 'AVAILABLE', to: 'RESERVED', amount: '7.50', key: 'payout:1:reserve', entryType: 'PAYOUT_RESERVED', description: 'Reserve' }, {});
    assert.equal(wallet.availableBalance, '12.50');
    assert.equal(wallet.reservedBalance, '7.50');
    const entries = calls.filter(value => value.idempotencyKey);
    assert.deepEqual(entries.map(value => [value.bucket, value.direction, value.idempotencyKey]), [
      ['AVAILABLE', 'DEBIT', 'payout:1:reserve:debit'],
      ['RESERVED', 'CREDIT', 'payout:1:reserve:credit']
    ]);
  } finally {
    LedgerEntry.findOne = originalFindOne;
    LedgerEntry.create = originalCreate;
  }
});
