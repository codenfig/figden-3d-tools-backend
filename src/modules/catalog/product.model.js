const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const Product = sequelize.define('Product', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  sellerId: { type: DataTypes.UUID, allowNull: false, field: 'seller_id' },
  categoryId: { type: DataTypes.UUID, allowNull: false, field: 'category_id' },
  name: { type: DataTypes.STRING(160), allowNull: false },
  slug: { type: DataTypes.STRING(180), allowNull: false, unique: true },
  shortDescription: { type: DataTypes.STRING(300), allowNull: false, field: 'short_description' },
  description: { type: DataTypes.TEXT, allowNull: false },
  productType: { type: DataTypes.ENUM('BLENDER_ADDON', 'SCRIPT', 'THREE_D_MODEL', 'MATERIAL', 'TEXTURE', 'ANIMATION', 'OTHER'), allowNull: false, field: 'product_type' },
  priceAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, field: 'price_amount', validate: { min: 0 } },
  currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'USD' },
  status: { type: DataTypes.ENUM('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'), allowNull: false, defaultValue: 'DRAFT' },
  rejectionReason: { type: DataTypes.STRING(1000), allowNull: true, field: 'rejection_reason' },
  publishedAt: { type: DataTypes.DATE, allowNull: true, field: 'published_at' }
}, { tableName: 'products', underscored: true });
const Category = require('./category.model');
const SellerProfile = require('../sellers/seller.model');
Product.belongsTo(Category, { as: 'category', foreignKey: 'categoryId' });
Product.belongsTo(SellerProfile, { as: 'seller', foreignKey: 'sellerId' });
Category.hasMany(Product, { as: 'products', foreignKey: 'categoryId' });
SellerProfile.hasMany(Product, { as: 'products', foreignKey: 'sellerId' });
module.exports = Product;
