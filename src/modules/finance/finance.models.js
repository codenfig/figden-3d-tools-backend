const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

const SellerWallet = sequelize.define('SellerWallet', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  ownerType: { type: DataTypes.ENUM('SELLER', 'PLATFORM'), allowNull: false, field: 'owner_type' },
  sellerId: { type: DataTypes.UUID, allowNull: true, field: 'seller_id' },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  pendingBalance: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00', field: 'pending_balance' },
  availableBalance: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00', field: 'available_balance' },
  reservedBalance: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00', field: 'reserved_balance' },
  paidOutBalance: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: '0.00', field: 'paid_out_balance' }
}, { tableName: 'seller_wallets', underscored: true });

const LedgerEntry = sequelize.define('SellerLedgerEntry', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  walletId: { type: DataTypes.UUID, allowNull: false, field: 'wallet_id' },
  entryType: { type: DataTypes.STRING(50), allowNull: false, field: 'entry_type' },
  bucket: { type: DataTypes.ENUM('PENDING', 'AVAILABLE', 'RESERVED', 'PAID_OUT'), allowNull: false },
  direction: { type: DataTypes.ENUM('CREDIT', 'DEBIT'), allowNull: false },
  amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  idempotencyKey: { type: DataTypes.STRING(180), allowNull: false, unique: true, field: 'idempotency_key' },
  orderId: { type: DataTypes.UUID, allowNull: true, field: 'order_id' },
  orderItemId: { type: DataTypes.UUID, allowNull: true, field: 'order_item_id' },
  payoutRequestId: { type: DataTypes.UUID, allowNull: true, field: 'payout_request_id' },
  description: { type: DataTypes.STRING(500), allowNull: true },
  metadata: { type: DataTypes.JSONB, allowNull: true },
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' }
}, { tableName: 'seller_ledger_entries', underscored: true, timestamps: false });

const PayoutRequest = sequelize.define('SellerPayoutRequest', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  sellerId: { type: DataTypes.UUID, allowNull: false, field: 'seller_id' },
  idempotencyKey: { type: DataTypes.STRING(120), allowNull: true, field: 'idempotency_key' },
  walletId: { type: DataTypes.UUID, allowNull: false, field: 'wallet_id' },
  amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  status: { type: DataTypes.ENUM('REQUESTED', 'APPROVED', 'PAID', 'FAILED', 'CANCELLED'), allowNull: false, defaultValue: 'REQUESTED' },
  sellerNote: { type: DataTypes.STRING(500), allowNull: true, field: 'seller_note' },
  adminNote: { type: DataTypes.STRING(1000), allowNull: true, field: 'admin_note' },
  externalReference: { type: DataTypes.STRING(160), allowNull: true, field: 'external_reference' },
  reviewedBy: { type: DataTypes.UUID, allowNull: true, field: 'reviewed_by' },
  reviewedAt: { type: DataTypes.DATE, allowNull: true, field: 'reviewed_at' },
  paidAt: { type: DataTypes.DATE, allowNull: true, field: 'paid_at' }
}, { tableName: 'seller_payout_requests', underscored: true });

SellerWallet.hasMany(LedgerEntry, { as: 'entries', foreignKey: 'walletId' });
LedgerEntry.belongsTo(SellerWallet, { foreignKey: 'walletId' });
SellerWallet.hasMany(PayoutRequest, { as: 'payoutRequests', foreignKey: 'walletId' });
PayoutRequest.belongsTo(SellerWallet, { foreignKey: 'walletId' });

module.exports = { SellerWallet, LedgerEntry, PayoutRequest };
