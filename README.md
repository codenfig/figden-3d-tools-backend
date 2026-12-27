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

## Database
Run migrations with `npm run db:migrate`. Do not use Sequelize `sync({ alter: true })` in production; use reviewed migrations.

## Security and launch readiness
Never commit `.env`, credentials, private keys, payment secrets or customer data. Configure production TLS, secure secret storage, exact CORS origins, rate limits, backups and monitoring before deployment. Configure a trusted email provider and implement email verification/password recovery before public launch.

Digital file storage and signed downloads, checkout, payments, commissions, seller wallets and weekly payouts are not yet implemented. Payment-provider eligibility, seller KYC, international payouts, tax treatment and marketplace legal requirements must be verified before enabling transactions.
