'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('seller_wallets', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      owner_type: { type: Sequelize.ENUM('SELLER', 'PLATFORM'), allowNull: false },
      seller_id: { type: Sequelize.UUID, allowNull: true, references: { model: 'seller_profiles', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      pending_balance: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00' },
      available_balance: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00' },
      reserved_balance: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00' },
      paid_out_balance: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.sequelize.query("ALTER TABLE seller_wallets ADD CONSTRAINT seller_wallet_owner_check CHECK ((owner_type = 'SELLER' AND seller_id IS NOT NULL) OR (owner_type = 'PLATFORM' AND seller_id IS NULL))");
    await queryInterface.sequelize.query("CREATE UNIQUE INDEX seller_wallets_seller_currency_unique ON seller_wallets (seller_id, currency) WHERE owner_type = 'SELLER'");
    await queryInterface.sequelize.query("CREATE UNIQUE INDEX seller_wallets_platform_currency_unique ON seller_wallets (currency) WHERE owner_type = 'PLATFORM'");

    await queryInterface.createTable('seller_ledger_entries', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      wallet_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'seller_wallets', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      entry_type: { type: Sequelize.STRING(50), allowNull: false },
      bucket: { type: Sequelize.ENUM('PENDING', 'AVAILABLE', 'RESERVED', 'PAID_OUT'), allowNull: false },
      direction: { type: Sequelize.ENUM('CREDIT', 'DEBIT'), allowNull: false },
      amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      idempotency_key: { type: Sequelize.STRING(180), allowNull: false, unique: true },
      order_id: { type: Sequelize.UUID, allowNull: true, references: { model: 'orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      order_item_id: { type: Sequelize.UUID, allowNull: true, references: { model: 'order_items', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      payout_request_id: { type: Sequelize.UUID, allowNull: true },
      description: { type: Sequelize.STRING(500), allowNull: true },
      metadata: { type: Sequelize.JSONB, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('seller_ledger_entries', ['wallet_id', 'created_at']);
    await queryInterface.addIndex('seller_ledger_entries', ['order_id']);
    await queryInterface.addIndex('seller_ledger_entries', ['payout_request_id']);

    await queryInterface.createTable('seller_payout_requests', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      seller_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'seller_profiles', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      wallet_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'seller_wallets', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      status: { type: Sequelize.ENUM('REQUESTED', 'APPROVED', 'PAID', 'FAILED', 'CANCELLED'), allowNull: false, defaultValue: 'REQUESTED' },
      seller_note: { type: Sequelize.STRING(500), allowNull: true },
      admin_note: { type: Sequelize.STRING(1000), allowNull: true },
      external_reference: { type: Sequelize.STRING(160), allowNull: true },
      reviewed_by: { type: Sequelize.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      reviewed_at: { type: Sequelize.DATE, allowNull: true },
      paid_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addConstraint('seller_ledger_entries', { fields: ['payout_request_id'], type: 'foreign key', name: 'seller_ledger_payout_request_fk', references: { table: 'seller_payout_requests', field: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' });
    await queryInterface.sequelize.query('ALTER TABLE seller_wallets ADD CONSTRAINT seller_wallet_balances_nonnegative CHECK (pending_balance >= 0 AND available_balance >= 0 AND reserved_balance >= 0 AND paid_out_balance >= 0)');
    await queryInterface.sequelize.query('ALTER TABLE seller_ledger_entries ADD CONSTRAINT seller_ledger_amount_positive CHECK (amount > 0)');
    await queryInterface.sequelize.query('ALTER TABLE seller_payout_requests ADD CONSTRAINT seller_payout_amount_positive CHECK (amount > 0)');
    await queryInterface.addIndex('seller_payout_requests', ['seller_id', 'created_at']);
    await queryInterface.addIndex('seller_payout_requests', ['status', 'created_at']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('seller_ledger_entries');
    await queryInterface.dropTable('seller_payout_requests');
    await queryInterface.dropTable('seller_wallets');
    for (const type of ['enum_seller_ledger_entries_bucket', 'enum_seller_ledger_entries_direction', 'enum_seller_payout_requests_status', 'enum_seller_wallets_owner_type']) {
      await queryInterface.sequelize.query(`DROP TYPE IF EXISTS "${type}";`);
    }
  }
};
