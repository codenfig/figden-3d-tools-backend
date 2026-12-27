'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('carts', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      user_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      status: { type: Sequelize.ENUM('ACTIVE', 'CHECKED_OUT', 'ABANDONED'), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('carts', ['user_id', 'status']);
    await queryInterface.sequelize.query("CREATE UNIQUE INDEX carts_one_active_per_user ON carts (user_id) WHERE status = 'ACTIVE'");

    await queryInterface.createTable('cart_items', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      cart_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'carts', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      product_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addConstraint('cart_items', { fields: ['cart_id', 'product_id'], type: 'unique', name: 'cart_items_cart_product_unique' });
    await queryInterface.addIndex('cart_items', ['product_id']);

    await queryInterface.createTable('orders', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      user_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      order_number: { type: Sequelize.STRING(40), allowNull: false, unique: true },
      status: { type: Sequelize.ENUM('PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED'), allowNull: false, defaultValue: 'PENDING_PAYMENT' },
      payment_status: { type: Sequelize.ENUM('UNPAID', 'PAID', 'FAILED', 'REFUNDED'), allowNull: false, defaultValue: 'UNPAID' },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      subtotal_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      commission_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      total_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('orders', ['user_id', 'created_at']);
    await queryInterface.addIndex('orders', ['status', 'payment_status']);

    await queryInterface.createTable('order_items', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      order_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      product_id: { type: Sequelize.UUID, allowNull: true, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      seller_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'seller_profiles', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      product_name: { type: Sequelize.STRING(160), allowNull: false },
      product_slug: { type: Sequelize.STRING(180), allowNull: false },
      unit_price: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      commission_rate: { type: Sequelize.DECIMAL(5, 2), allowNull: false },
      commission_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      seller_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('order_items', ['order_id']);
    await queryInterface.addIndex('order_items', ['seller_id']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('order_items');
    await queryInterface.dropTable('orders');
    await queryInterface.dropTable('cart_items');
    await queryInterface.dropTable('carts');
    for (const type of ['enum_orders_status', 'enum_orders_payment_status', 'enum_carts_status']) {
      await queryInterface.sequelize.query(`DROP TYPE IF EXISTS "${type}";`);
    }
  }
};
