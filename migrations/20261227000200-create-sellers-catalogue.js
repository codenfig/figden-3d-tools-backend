'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('seller_profiles', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      user_id: { type: Sequelize.UUID, allowNull: false, unique: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      display_name: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      slug: { type: Sequelize.STRING(120), allowNull: false, unique: true },
      bio: { type: Sequelize.TEXT, allowNull: true },
      country_code: { type: Sequelize.STRING(2), allowNull: true },
      website_url: { type: Sequelize.STRING(500), allowNull: true },
      status: { type: Sequelize.ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'), allowNull: false, defaultValue: 'PENDING' },
      reviewed_by: { type: Sequelize.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      reviewed_at: { type: Sequelize.DATE, allowNull: true },
      review_note: { type: Sequelize.STRING(1000), allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });

    await queryInterface.createTable('categories', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      name: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      slug: { type: Sequelize.STRING(120), allowNull: false, unique: true },
      description: { type: Sequelize.STRING(500), allowNull: true },
      parent_id: { type: Sequelize.UUID, allowNull: true, references: { model: 'categories', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      is_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });

    await queryInterface.createTable('products', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      seller_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'seller_profiles', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      category_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'categories', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      name: { type: Sequelize.STRING(160), allowNull: false },
      slug: { type: Sequelize.STRING(180), allowNull: false, unique: true },
      short_description: { type: Sequelize.STRING(300), allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: false },
      product_type: { type: Sequelize.ENUM('BLENDER_ADDON', 'SCRIPT', 'THREE_D_MODEL', 'MATERIAL', 'TEXTURE', 'ANIMATION', 'OTHER'), allowNull: false },
      price_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false, defaultValue: 'USD' },
      status: { type: Sequelize.ENUM('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'), allowNull: false, defaultValue: 'DRAFT' },
      rejection_reason: { type: Sequelize.STRING(1000), allowNull: true },
      published_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('products', ['seller_id', 'status']);
    await queryInterface.addIndex('products', ['category_id', 'status']);
    await queryInterface.addIndex('products', ['status', 'published_at']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('products');
    await queryInterface.dropTable('categories');
    await queryInterface.dropTable('seller_profiles');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_seller_profiles_status";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_products_product_type";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_products_status";');
  }
};
