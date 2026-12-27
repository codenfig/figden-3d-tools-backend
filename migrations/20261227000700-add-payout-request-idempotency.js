'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('seller_payout_requests', 'idempotency_key', {
      type: Sequelize.STRING(120),
      allowNull: true
    });
    await queryInterface.addIndex('seller_payout_requests', ['seller_id', 'idempotency_key'], {
      name: 'seller_payout_seller_idempotency_unique',
      unique: true,
      where: { idempotency_key: { [Sequelize.Op.ne]: null } }
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('seller_payout_requests', 'seller_payout_seller_idempotency_unique');
    await queryInterface.removeColumn('seller_payout_requests', 'idempotency_key');
  }
};
