const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const SellerProfile = sequelize.define('SellerProfile', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: false, unique: true, field: 'user_id' },
  displayName: { type: DataTypes.STRING(100), allowNull: false, unique: true, field: 'display_name' },
  slug: { type: DataTypes.STRING(120), allowNull: false, unique: true },
  bio: { type: DataTypes.TEXT, allowNull: true },
  countryCode: { type: DataTypes.STRING(2), allowNull: true, field: 'country_code' },
  websiteUrl: { type: DataTypes.STRING(500), allowNull: true, field: 'website_url' },
  status: { type: DataTypes.ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'), allowNull: false, defaultValue: 'PENDING' },
  reviewedBy: { type: DataTypes.UUID, allowNull: true, field: 'reviewed_by' },
  reviewedAt: { type: DataTypes.DATE, allowNull: true, field: 'reviewed_at' },
  reviewNote: { type: DataTypes.STRING(1000), allowNull: true, field: 'review_note' }
}, { tableName: 'seller_profiles', underscored: true });
const User = require('../users/user.model');
SellerProfile.belongsTo(User, { as: 'user', foreignKey: 'userId' });
User.hasOne(SellerProfile, { as: 'sellerProfile', foreignKey: 'userId' });
module.exports = SellerProfile;
