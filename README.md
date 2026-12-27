# Figden 3D Tools Backend

Backend API for the Figden 3D Tools multi-vendor marketplace for Blender add-ons, scripts, 3D models, materials, textures and other digital assets.

## Technology
- Node.js / Express
- PostgreSQL
- Sequelize ORM and migrations
- Angular frontend in a separate project

## Local setup
1. Install a supported Node.js LTS release and PostgreSQL.
2. Clone this repository and run `npm install`.
3. Create a PostgreSQL database named `figden_db`.
4. Copy `.env.example` to `.env` and set a strong, private `DATABASE_URL`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
5. Run `npm run db:migrate`.
6. Run `npm test`.
7. Run `npm run dev`.
8. Check `GET http://localhost:8090/api/health` and `GET http://localhost:8090/api/health/db`.

## Implemented API

### Authentication
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout` (Bearer access token)
- `GET /api/auth/me` (Bearer access token)

### Users
- `GET /api/users/me` (authenticated)
- `PATCH /api/users/me` (authenticated)
- `GET /api/users` (ADMIN or SUPER_ADMIN)

### Sellers
- `POST /api/sellers/apply` (authenticated)
- `GET /api/sellers/me` (authenticated)
- `GET /api/sellers/applications` (ADMIN or SUPER_ADMIN; optional status filter)
- `PATCH /api/sellers/:id/review` (ADMIN or SUPER_ADMIN)

### Catalogue
- `GET /api/catalog/categories`
- `POST /api/catalog/categories` (ADMIN or SUPER_ADMIN)
- `GET /api/catalog/products` (published products; pagination and filters)
- `GET /api/catalog/products/:slug`
- `POST /api/catalog/products` (approved seller)
- `GET /api/catalog/seller/products` (authenticated)
- `POST /api/catalog/seller/products/:id/submit` (approved seller)
- `PATCH /api/catalog/admin/products/:id/review` (ADMIN or SUPER_ADMIN)

### Digital asset storage
Private S3-compatible object storage is configured through `.env`:
- `S3_ENDPOINT` (optional for AWS S3; set for providers such as Cloudflare R2 or MinIO)
- `S3_REGION`
- `S3_BUCKET`
- `S3_ACCESS_KEY_ID`
- `S3_SECRET_ACCESS_KEY`
- `S3_FORCE_PATH_STYLE` (usually true for local MinIO)

The bucket must remain private and must not have public-read access. Configure CORS on the bucket to allow the Angular frontend origin to send PUT requests with the signed `Content-Type` header. Never expose storage credentials to the frontend.

Seller upload workflow:
1. Request a signed upload URL with `POST /api/storage/products/:productId/files/upload-url`.
2. POST a multipart form to the returned `uploadUrl`; append every returned `fields` entry and then append the binary file under the `file` field. The signed policy enforces the maximum object size and exact MIME `Content-Type`.
3. Confirm upload with `POST /api/storage/files/:fileId/complete`.
4. Retrieve seller-owned file metadata with `GET /api/storage/products/:productId/files`.

The API currently accepts selected Blender, 3D, image, archive and documentation formats up to 2 GB. The signed POST policy limits uploaded object size and fixes the declared MIME type; upload completion independently checks the stored object size and content type. The signed upload URL expires after 10 minutes; download URLs expire after 2 minutes. Product files remain private. Download access is currently limited to the owning approved seller and administrators; customer entitlement checks will be connected to orders/licences before customer downloads are enabled. Perform malware scanning and archive inspection before publishing seller uploads.

### Cart and orders
- `GET /api/commerce/cart` (authenticated)
- `POST /api/commerce/cart/items` with `{ "productId": "<published-product-uuid>" }` (authenticated)
- `DELETE /api/commerce/cart/items/:itemId` (authenticated)
- `POST /api/commerce/checkout` (authenticated; creates a pending, unpaid order)
- `GET /api/commerce/orders` (authenticated; paginated customer order history)

Checkout uses catalogue prices from the database, requires all cart items to share one currency, and snapshots product names, seller IDs, prices and the proposed 20% commission split into order records. The commission rate is an initial implementation assumption and should be made configurable before launch. Digital products are single-quantity cart entries.

### Payments (Flutterwave integration foundation)
- `POST /api/payments/orders/:orderId/checkout` (authenticated; creates a hosted Flutterwave checkout session)
- `GET /api/payments/orders/:orderId/status` (authenticated; reads the customer's payment state)
- `GET /api/payments/flutterwave/callback` (provider redirect; verifies the transaction server-side before updating an order)
- `POST /api/payments/flutterwave/webhook` (public provider webhook; requires the configured `verif-hash` signature)

Configure `FLW_SECRET_KEY`, `FLW_SECRET_HASH` and `FLW_CALLBACK_URL` in the backend environment. The callback URL must be publicly reachable over HTTPS in production and registered in the Flutterwave dashboard. Keep the secret key and webhook hash out of source control. Use Flutterwave test-mode credentials before live credentials. TZS checkout defaults to `card,mobilemoneytanzania`; international checkout defaults to `card`. Set `FLW_TZS_PAYMENT_OPTIONS` and `FLW_INTL_PAYMENT_OPTIONS` only to methods enabled for the merchant account.

The backend creates a payment attempt against an existing unpaid order, uses the server-stored order amount/currency, and verifies the provider transaction ID, reference, status, exact amount and currency before marking an order PAID. A successful verified payment now creates immutable seller and platform ledger credits using the order-item commission snapshots. Webhook requests are checked against `FLW_SECRET_HASH`, and verification failures return a retryable server error. The browser redirect is not trusted as proof of payment.

### Seller wallets and payouts (accounting foundation only)
- `GET /api/finance/seller/wallet` (approved seller; balances separated by currency)
- `GET /api/finance/seller/ledger` (approved seller; paginated immutable ledger)
- `POST /api/finance/seller/payout-requests` with `{ "amount": "25.00", "currency": "USD", "note": "..." }`
- `GET /api/finance/seller/payout-requests` (approved seller)
- `GET /api/finance/admin/payout-requests` (ADMIN or SUPER_ADMIN; optional status filter)
- `PATCH /api/finance/admin/payout-requests/:id` (ADMIN or SUPER_ADMIN; approve, mark paid, fail or cancel)
- `POST /api/finance/admin/release-pending` (ADMIN or SUPER_ADMIN; manually release seller funds after settlement/hold checks)

Wallets keep pending, available, reserved and paid-out balances separately for each currency. Ledger entries are append-only, use unique idempotency keys, and record both sides of balance movements. A verified payment initially credits seller earnings and platform commission to PENDING. An administrator must confirm settlement/hold conditions before moving seller funds to AVAILABLE. A seller payout request reserves available funds; failed/cancelled requests return them to AVAILABLE. Marking a request PAID records an externally completed payment and requires an external reference.

**No automatic seller transfer is performed by this module.** Weekly payout scheduling, seller bank/mobile-money beneficiary verification, provider transfer API integration, transfer webhooks, refunds/chargebacks and automated reconciliation are not yet implemented. Do not treat an approved payout request as a transfer instruction or promise a payout date.

**Marketplace settlement limitation:** this initial integration collects the full order amount into the configured Figden merchant account. It does not split funds to seller subaccounts. Do not enable live marketplace sales until Flutterwave confirms in writing that the Figden business account, seller onboarding/KYC, Tanzanian and international seller subaccounts, settlement currencies, split-payment configuration, fees, refunds and payout model are supported.

## Database
Run migrations with `npm run db:migrate`. Do not use Sequelize `sync({ alter: true })` in production; use reviewed migrations.

## Security and launch readiness
Never commit `.env`, credentials, private keys, payment secrets or customer data. Configure production TLS, secure secret storage, exact CORS origins, rate limits, backups and monitoring before deployment. Configure a trusted email provider and implement email verification/password recovery before public launch. Perform a full migration review, PostgreSQL integration test, Flutterwave sandbox payment and webhook test, and payout reconciliation test before launch.
