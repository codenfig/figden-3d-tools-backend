const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const ProductFile = sequelize.define('ProductFile', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' },
  uploadedBy: { type: DataTypes.UUID, allowNull: false, field: 'uploaded_by' },
  fileRole: { type: DataTypes.ENUM('MAIN', 'UPDATE', 'PREVIEW', 'DOCUMENT'), allowNull: false, defaultValue: 'MAIN', field: 'file_role' },
  storageKey: { type: DataTypes.STRING(700), allowNull: false, unique: true, field: 'storage_key' },
  originalName: { type: DataTypes.STRING(255), allowNull: false, field: 'original_name' },
  mimeType: { type: DataTypes.STRING(150), allowNull: false, field: 'mime_type' },
  sizeBytes: { type: DataTypes.BIGINT, allowNull: true, field: 'size_bytes' },
  checksumSha256: { type: DataTypes.STRING(64), allowNull: true, field: 'checksum_sha256' },
  status: { type: DataTypes.ENUM('PENDING_UPLOAD', 'AVAILABLE', 'REJECTED'), allowNull: false, defaultValue: 'PENDING_UPLOAD' },
  uploadedAt: { type: DataTypes.DATE, allowNull: true, field: 'uploaded_at' }
}, { tableName: 'product_files', underscored: true });

module.exports = ProductFile;
