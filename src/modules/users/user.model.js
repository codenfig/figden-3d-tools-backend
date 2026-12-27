const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

const User = sequelize.define('User', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  fullName: { type: DataTypes.STRING(120), allowNull: false, field: 'full_name' },
  email: { type: DataTypes.STRING(254), allowNull: false, unique: true, validate: { isEmail: true } },
  passwordHash: { type: DataTypes.STRING(255), allowNull: false, field: 'password_hash' },
  role: { type: DataTypes.ENUM('CUSTOMER', 'SELLER', 'ADMIN', 'SUPER_ADMIN'), allowNull: false, defaultValue: 'CUSTOMER' },
  status: { type: DataTypes.ENUM('ACTIVE', 'PENDING', 'SUSPENDED'), allowNull: false, defaultValue: 'ACTIVE' },
  emailVerifiedAt: { type: DataTypes.DATE, allowNull: true, field: 'email_verified_at' },
  lastLoginAt: { type: DataTypes.DATE, allowNull: true, field: 'last_login_at' }
}, { tableName: 'users', underscored: true });

module.exports = User;
