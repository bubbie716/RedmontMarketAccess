# Redmont Market Access Database Setup

Redmont Market Access must use a PostgreSQL database dedicated to this app. Never reuse a source-project or shared database.

## Connection

Copy `.env.example` to `.env` and set `ROBINHOOD_DATABASE_URL` to the dedicated database. The variable name is deliberate: generic `DATABASE_URL` fallbacks are not used.

## Migration baseline

The active Redmont Market Access-only Prisma schema is `prisma/robinhood/schema.prisma`. Its initial migration is `prisma/robinhood/migrations/20261028030000_robinhood_initial_baseline/migration.sql`. It creates 37 tables for user identity, consent, personal portfolios, stock/bond/crypto orders, crypto operations, notifications, and operator records. It creates no Bank, company, card, lending, or payment tables.

The Redmont Market Access schema is the only application schema in this project. Its migration history is maintained under `prisma/robinhood/migrations/`.

The November 8, 2026 security migration hashes existing `Session.sessionToken` values in place and creates the `RateLimitBucket` table used for production-wide request limits. It preserves current session cookies. Apply it only after confirming the target database and complete migration history; deploy the matching application code after the migration succeeds.

This baseline is for a **new, empty Redmont Market Access database only**. Do not run it against an existing database or another product's database. Existing databases need deliberate history reconciliation; do not solve that by resetting or dropping data.

## Commands

```bash
# Generate the shared application client; does not apply migrations.
npm run db:generate

# Local development: apply pending migrations and create a new migration if schema changed.
npm run db:migrate

# Deployment: apply committed migrations only.
npm run db:deploy
```

The bare command `npx prisma migrate` is only a command group and does not migrate anything; use the package scripts above, which explicitly target `prisma/robinhood/schema.prisma`. Confirm the selected database before either migration command. `db:deploy` is for deployment, not schema editing.

## Current schema boundary

The application and database are Redmont Market Access-only. Do not add unrelated product models or reuse another product’s database.
