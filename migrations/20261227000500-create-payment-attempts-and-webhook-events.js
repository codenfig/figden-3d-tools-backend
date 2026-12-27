'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('payment_attempts', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      order_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      user_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      provider: { type: Sequelize.STRING(40), allowNull: false },
      tx_ref: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      provider_transaction_id: { type: Sequelize.STRING(100), allowNull: true, unique: true },
      status: { type: Sequelize.ENUM('INITIATING', 'PENDING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'REQUIRES_REVIEW'), allowNull: false, defaultValue: 'INITIATING' },
      amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      checkout_url: { type: Sequelize.TEXT, allowNull: true },
      provider_response: { type: Sequelize.JSONB, allowNull: true },
      verified_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('payment_attempts', ['order_id', 'created_at']);
    await queryInterface.addIndex('payment_attempts', ['user_id', 'status']);

    await queryInterface.createTable('payment_webhook_events', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      provider: { type: Sequelize.STRING(40), allowNull: false },
      event_key: { type: Sequelize.STRING(160), allowNull: false },
      tx_ref: { type: Sequelize.STRING(100), allowNull: true },
      payload: { type: Sequelize.JSONB, allowNull: false },
      processed_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addConstraint('payment_webhook_events', {
      fields: ['provider', 'event_key'], type: 'unique', name: 'payment_webhook_events_provider_event_unique'
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('payment_webhook_events');
    await queryInterface.dropTable('payment_attempts');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_payment_attempts_status";');
  }
};
