const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

if (!process.env.DATABASE_URL) {
  test('payout lifecycle integration (requires DATABASE_URL)', { skip: true }, () => {});
} else {
  const sequelize = require('../src/config/database');
  const User = require('../src/modules/users/user.model');
  const SellerProfile = require('../src/modules/sellers/seller.model');
  const { SellerWallet, LedgerEntry, PayoutRequest } = require('../src/modules/finance/finance.models');
  const finance = require('../src/modules/finance/finance.service');

  test('payout requests are idempotent, lifecycle-safe and cannot overdraw wallets', async () => {
    await sequelize.authenticate();
    const suffix = randomUUID();
    let user;
    let seller;
    let wallet;

    try {
      user = await User.create({
        fullName: 'Payout Integration Test',
        email: `payout-${suffix}@figden.test`,
        passwordHash: 'not-a-real-password-hash'
      });
      seller = await SellerProfile.create({
        userId: user.id,
        displayName: `Payout Test ${suffix.slice(0, 8)}`,
        slug: `payout-test-${suffix}`,
        status: 'APPROVED'
      });
      wallet = await SellerWallet.create({
        ownerType: 'SELLER', sellerId: seller.id, currency: 'USD',
        pendingBalance: '0.00', availableBalance: '1000.00',
        reservedBalance: '0.00', paidOutBalance: '0.00'
      });

      // Repeating the same request key and payload returns the original
      // request and does not reserve funds or create ledger entries twice.
      const first = await finance.createPayoutRequest({
        sellerId: seller.id, currency: 'USD', amount: '25.50',
        idempotencyKey: `idem-${suffix}-same`, sellerNote: 'Weekly payout'
      });
      const replay = await finance.createPayoutRequest({
        sellerId: seller.id, currency: 'USD', amount: '25.50',
        idempotencyKey: `idem-${suffix}-same`, sellerNote: 'Weekly payout'
      });
      assert.equal(first.replayed, false);
      assert.equal(replay.replayed, true);
      assert.equal(replay.payout.id, first.payout.id);
      await wallet.reload();
      assert.equal(wallet.availableBalance, '974.50');
      assert.equal(wallet.reservedBalance, '25.50');
      assert.equal(await LedgerEntry.count({ where: { payoutRequestId: first.payout.id } }), 2);

      await assert.rejects(
        finance.createPayoutRequest({
          sellerId: seller.id, currency: 'USD', amount: '26.00',
          idempotencyKey: `idem-${suffix}-same`, sellerNote: 'Weekly payout'
        }),
        error => error.status === 409
      );

      // Approved -> paid transfers reserved funds to the paid-out bucket.
      await sequelize.transaction(async transaction => {
        const payout = await PayoutRequest.findByPk(first.payout.id, { transaction, lock: transaction.LOCK.UPDATE });
        assert.equal(finance.canTransitionPayout(payout.status, 'APPROVED'), true);
        await payout.update({ status: 'APPROVED' }, { transaction });
        const lockedWallet = await SellerWallet.findByPk(wallet.id, { transaction, lock: transaction.LOCK.UPDATE });
        await finance.moveBalance({
          wallet: lockedWallet, from: 'RESERVED', to: 'PAID_OUT', amount: payout.amount,
          key: `payout:${payout.id}:paid`, entryType: 'PAYOUT_PAID',
          payoutRequestId: payout.id, description: 'Integration test payout paid'
        }, transaction);
        await payout.update({ status: 'PAID', externalReference: `test-${suffix}`, paidAt: new Date() }, { transaction });
      });

      // Approved -> failed restores reserved funds to available.
      const failed = await finance.createPayoutRequest({
        sellerId: seller.id, currency: 'USD', amount: '40.00',
        idempotencyKey: `idem-${suffix}-failed`
      });
      await sequelize.transaction(async transaction => {
        const payout = await PayoutRequest.findByPk(failed.payout.id, { transaction, lock: transaction.LOCK.UPDATE });
        await payout.update({ status: 'APPROVED' }, { transaction });
        const lockedWallet = await SellerWallet.findByPk(wallet.id, { transaction, lock: transaction.LOCK.UPDATE });
        await finance.moveBalance({
          wallet: lockedWallet, from: 'RESERVED', to: 'AVAILABLE', amount: payout.amount,
          key: `payout:${payout.id}:release`, entryType: 'PAYOUT_FAILED_RELEASE',
          payoutRequestId: payout.id, description: 'Integration test failed payout release'
        }, transaction);
        await payout.update({ status: 'FAILED' }, { transaction });
      });

      // REQUESTED -> cancelled also releases the reservation.
      const cancelled = await finance.createPayoutRequest({
        sellerId: seller.id, currency: 'USD', amount: '15.00',
        idempotencyKey: `idem-${suffix}-cancelled`
      });
      await sequelize.transaction(async transaction => {
        const payout = await PayoutRequest.findByPk(cancelled.payout.id, { transaction, lock: transaction.LOCK.UPDATE });
        assert.equal(finance.canTransitionPayout(payout.status, 'CANCELLED'), true);
        const lockedWallet = await SellerWallet.findByPk(wallet.id, { transaction, lock: transaction.LOCK.UPDATE });
        await finance.moveBalance({
          wallet: lockedWallet, from: 'RESERVED', to: 'AVAILABLE', amount: payout.amount,
          key: `payout:${payout.id}:release`, entryType: 'PAYOUT_CANCELLED_RELEASE',
          payoutRequestId: payout.id, description: 'Integration test cancelled payout release'
        }, transaction);
        await payout.update({ status: 'CANCELLED' }, { transaction });
      });

      // Two simultaneous requests cannot reserve more than the available
      // wallet balance. A serialization conflict is an acceptable loser;
      // callers retry with the same idempotency key.
      const concurrent = await Promise.allSettled([
        finance.createPayoutRequest({ sellerId: seller.id, currency: 'USD', amount: '800.00', idempotencyKey: `idem-${suffix}-race-a` }),
        finance.createPayoutRequest({ sellerId: seller.id, currency: 'USD', amount: '800.00', idempotencyKey: `idem-${suffix}-race-b` })
      ]);
      assert.equal(concurrent.filter(result => result.status === 'fulfilled').length, 1);
      await wallet.reload();
      assert.ok(Number(wallet.availableBalance) >= 0);
      assert.ok(Number(wallet.reservedBalance) >= 0);
      assert.ok(Number(wallet.availableBalance) + Number(wallet.reservedBalance) <= 1000.01);
    } finally {
      if (wallet) {
        await LedgerEntry.destroy({ where: { walletId: wallet.id } });
        await PayoutRequest.destroy({ where: { walletId: wallet.id } });
        await SellerWallet.destroy({ where: { id: wallet.id } });
      }
      if (seller) await SellerProfile.destroy({ where: { id: seller.id } });
      if (user) await User.destroy({ where: { id: user.id } });
      await sequelize.close();
    }
  });
}
