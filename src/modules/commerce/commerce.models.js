const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const Product = require('../catalog/product.model');

const Cart = sequelize.define('Cart', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  status: { type: DataTypes.ENUM('ACTIVE', 'CHECKED_OUT', 'ABANDONED'), allowNull: false, defaultValue: 'ACTIVE' }
}, { tableName: 'carts', underscored: true });

const CartItem = sequelize.define('CartItem', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  cartId: { type: DataTypes.UUID, allowNull: false, field: 'cart_id' },
  productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' }
}, { tableName: 'cart_items', underscored: true });

const Order = sequelize.define('Order', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  orderNumber: { type: DataTypes.STRING(40), allowNull: false, unique: true, field: 'order_number' },
  status: { type: DataTypes.ENUM('PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED'), allowNull: false, defaultValue: 'PENDING_PAYMENT' },
  paymentStatus: { type: DataTypes.ENUM('UNPAID', 'PAID', 'FAILED', 'REFUNDED'), allowNull: false, defaultValue: 'UNPAID', field: 'payment_status' },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  subtotalAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'subtotal_amount' },
  commissionAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'commission_amount' },
  totalAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'total_amount' }
}, { tableName: 'orders', underscored: true });

const OrderItem = sequelize.define('OrderItem', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  orderId: { type: DataTypes.UUID, allowNull: false, field: 'order_id' },
  productId: { type: DataTypes.UUID, allowNull: true, field: 'product_id' },
  sellerId: { type: DataTypes.UUID, allowNull: false, field: 'seller_id' },
  productName: { type: DataTypes.STRING(160), allowNull: false, field: 'product_name' },
  productSlug: { type: DataTypes.STRING(180), allowNull: false, field: 'product_slug' },
  unitPrice: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'unit_price' },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  commissionRate: { type: DataTypes.DECIMAL(5, 2), allowNull: false, field: 'commission_rate' },
  commissionAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'commission_amount' },
  sellerAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, field: 'seller_amount' }
}, { tableName: 'order_items', underscored: true });

Cart.hasMany(CartItem, { as: 'items', foreignKey: 'cartId', onDelete: 'CASCADE' });
CartItem.belongsTo(Cart, { foreignKey: 'cartId' });
CartItem.belongsTo(Product, { as: 'product', foreignKey: 'productId' });
Order.hasMany(OrderItem, { as: 'items', foreignKey: 'orderId' });
OrderItem.belongsTo(Order, { foreignKey: 'orderId' });

module.exports = { Cart, CartItem, Order, OrderItem };
