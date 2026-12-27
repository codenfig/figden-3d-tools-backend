const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const Category = sequelize.define('Category', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  slug: { type: DataTypes.STRING(120), allowNull: false, unique: true },
  description: { type: DataTypes.STRING(500), allowNull: true },
  parentId: { type: DataTypes.UUID, allowNull: true, field: 'parent_id' },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' }
}, { tableName: 'categories', underscored: true });
module.exports = Category;
