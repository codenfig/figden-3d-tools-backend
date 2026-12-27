const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

const PaymentAttempt = sequelize.define('PaymentAttempt', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  orderId: { type: DataTypes.UUID, allowNull: false, field: 'order_id' },
  userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  provider: { type: DataTypes.STRING(40), allowNull: false },
  txRef: { type: DataTypes.STRING(100), allowNull: false, unique: true, field: 'tx_ref' },
  providerTransactionId: { type: DataTypes.STRING(100), allowNull: true, unique: true, field: 'provider_transaction_id' },
  status: { type: DataTypes.ENUM('INITIATING', 'PENDING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'REQUIRES_REVIEW'), allowNull: false, defaultValue: 'INITIATING' },
  amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  checkoutUrl: { type: DataTypes.TEXT, allowNull: true, field: 'checkout_url' },
  providerResponse: { type: DataTypes.JSONB, allowNull: true, field: 'provider_response' },
  verifiedAt: { type: DataTypes.DATE, allowNull: true, field: 'verified_at' }
}, { tableName: 'payment_attempts', underscored: true });

const PaymentWebhookEvent = sequelize.define('PaymentWebhookEvent', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  provider: { type: DataTypes.STRING(40), allowNull: false },
  eventKey: { type: DataTypes.STRING(160), allowNull: false, field: 'event_key' },
  txRef: { type: DataTypes.STRING(100), allowNull: true, field: 'tx_ref' },
  payload: { type: DataTypes.JSONB, allowNull: false },
  processedAt: { type: DataTypes.DATE, allowNull: true, field: 'processed_at' }
}, { tableName: 'payment_webhook_events', underscored: true });

module.exports = { PaymentAttempt, PaymentWebhookEvent };
