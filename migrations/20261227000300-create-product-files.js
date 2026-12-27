'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('product_files', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false, defaultValue: Sequelize.UUIDV4 },
      product_id: { type: Sequelize.UUID, allowNull: false, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      uploaded_by: { type: Sequelize.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
      file_role: { type: Sequelize.ENUM('MAIN', 'UPDATE', 'PREVIEW', 'DOCUMENT'), allowNull: false, defaultValue: 'MAIN' },
      storage_key: { type: Sequelize.STRING(700), allowNull: false, unique: true },
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      mime_type: { type: Sequelize.STRING(150), allowNull: false },
      size_bytes: { type: Sequelize.BIGINT, allowNull: true },
      checksum_sha256: { type: Sequelize.STRING(64), allowNull: true },
      status: { type: Sequelize.ENUM('PENDING_UPLOAD', 'AVAILABLE', 'REJECTED'), allowNull: false, defaultValue: 'PENDING_UPLOAD' },
      uploaded_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
    await queryInterface.addIndex('product_files', ['product_id', 'status']);
    await queryInterface.addIndex('product_files', ['uploaded_by']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('product_files');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_product_files_file_role";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_product_files_status";');
  }
};
