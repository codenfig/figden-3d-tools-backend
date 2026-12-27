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
4. Copy `.env.example` to `.env` and set a strong, private `DATABASE_URL`.
5. Run `npm run dev`.
6. Check `GET http://localhost:8090/api/health` and `GET http://localhost:8090/api/health/db`.

## Database
Run migrations with `npm run db:migrate`. Do not use Sequelize `sync({ alter: true })` in production; use reviewed migrations.

## Security
Never commit `.env`, credentials, private keys, payment secrets or customer data. Configure production TLS, secure secrets, CORS origins, rate limits, backups and monitoring before deployment.

## Planned modules
Authentication, users, seller onboarding, products, categories, product files, carts, orders, payments, commissions, wallets, payouts, licences, reviews and administration.

Payment-provider eligibility, seller KYC, international payouts, tax treatment and marketplace legal requirements must be verified before enabling real transactions.
