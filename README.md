# Redmont Market Access

Standalone Redmont Market Access-branded application for a fictional Redmont role-play brokerage.

Redmont Market Access is a fictional in-game product for the Redmont role-play economy. It is not a real-world financial service.

## What is isolated

- Customer sign-in uses its own Discord OAuth application and the `robinhood_session` cookie.
- User provisioning and portfolios are personal-account-only.
- Customer pages are Home, Markets, Portfolio, Watchlist, and Activity. Crypto is not exposed on the public-facing site.
- The current Terms of Service and Privacy Notice are on public `/terms`; public `/support` links to RMA account help and TSE market information. New signups and users prompted by `/send-terms` land on `/terminal` with the terms acceptance modal over the workspace, and must accept before using the site.
- The web operator console has been removed from active routes; /internal/* redirects away. Its old page source is archived under archive/internal-web-console/. Staff operations use a Discord bot maintained and deployed from its own repository. The bot’s owner-only `/send-terms` command requires all signed-in users to accept the current Terms and Privacy Notice on their next visit.
- The market adapter defaults to unavailable and fails closed until a Redmont/TSE connection is configured.

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill in a dedicated Discord OAuth app and unique secrets. The app reads only `ROBINHOOD_DISCORD_CLIENT_ID`, `ROBINHOOD_DISCORD_CLIENT_SECRET`, and `ROBINHOOD_DISCORD_REDIRECT_URI`; legacy `DISCORD_*` values are intentionally ignored. Website-side signup role grants and initial withdrawal messages also use the Discord settings in the root `.env` until those actions move into the bot.
3. For local development, register `http://localhost:3000/api/auth/discord/callback` in Discord Developer Portal → OAuth2 → Redirects. For hosting, add the exact deployed callback URL (`https://YOUR-RMA-DOMAIN/api/auth/discord/callback`) both there and to `ROBINHOOD_DISCORD_REDIRECT_URI`. Multiple URLs can be comma-separated.
4. Create a new, empty PostgreSQL database named for Redmont Market Access. Set `ROBINHOOD_DATABASE_URL` to that database only.
5. Generate the Prisma client with `npm run db:generate`.
6. Start the app with `npm run dev` from this folder. Restart the dev server after editing `.env`; Vite reads it at startup.

For Vercel, set the Redmont Market Access variables in the Redmont Market Access Vercel project with this folder as its Root Directory. A local `.env` does not configure Vercel. `.env.example` contains placeholders only.

Deposit polling is scheduled by a systemd timer on the Linux mini PC. See [the mini PC setup guide](./docs/mini-pc-treasury-cron.md). The timer calls the protected production route; it does not require the website checkout or Node.js on the mini PC.

Scheduled-trade execution is also triggered by a separate systemd timer on the Linux mini PC. See [the scheduled-trade timer guide](./docs/mini-pc-scheduled-trades-cron.md). It reuses the deposit poller's site URL and cron secret.

## Paper trading

`ROBINHOOD_PAPER_TRADING` is a server-only, global switch and defaults to `false`. When enabled, customers use a separate paper ledger with $100,000 in one initial Paper portfolio. They can create additional paper portfolios, transfer paper cash between them, and place simulated stock or bond orders using read-only live TSE market data. Paper balances, holdings, orders, and activity are stored separately from the live customer ledger and are not included in Discord bot finance reports.

Paper mode blocks deposits, withdrawals, account verification, TSE order submission/cancellation, and scheduled-order creation or execution. Their website entry points remain visible and explain that the action is disabled; paper portfolio transfers remain available. The treasury and bond-cashflow pollers skip work, while the website keeps market and quote reads available. Existing live scheduled-order records remain visible in Activity, but their execution timer skips them while paper mode is on. Review or cancel any live schedules before switching the mode back off, since they can become eligible for execution again afterward.

Before enabling paper mode on a deployed website, apply the `TerminalPaperAccount` migration to the intended RMA database after verifying its target and migration history. The app does not apply this migration automatically. Set `ROBINHOOD_PAPER_TRADING=true` only in the website server environment; do not add it to the separate Discord bot environment. Keep the setting off in normal live operation.

Use a dedicated Redmont Market Access database and credentials. No secret values belong in source control.

## Discord bot

The staff bot is maintained in its own repository and connects through Discord Gateway. It runs independently from this website and does not need a public website endpoint. See the bot repository README for local development and Linux hosting instructions.

The website still uses its own Discord integration for signup Investor role grants and initial withdrawal queue messages. Those website settings stay in the root .env until these actions move into the bot.

## Database migrations

Redmont Market Access’s application schema is `prisma/robinhood/schema.prisma`; its fresh-database baseline is under `prisma/robinhood/migrations/`. It creates Redmont Market Access identity, consent, portfolios, orders, crypto, notifications, and operator records.

Use the dedicated, empty Redmont Market Access database configured by `ROBINHOOD_DATABASE_URL`:

```bash
npm run db:generate
npm run db:migrate
```

`db:migrate` runs `prisma migrate dev` against the Redmont Market Access schema. For a deployment, use `npm run db:deploy` only after confirming the target is the intended Redmont Market Access database. The baseline is intended for a fresh database and must not be applied over another product’s migration history.

## Current market boundary

The server-side TSE adapter supports stock and bond directories, quotes, price history, order previews, order submission and cancellation, plus local fill/cash/position reconciliation. Bonds are available from the Markets page and their security pages; bond positions are stored separately from stocks that share the same symbol. The 5-second mini-PC poll also reads the TSE custody account history and credits settled bond coupon and call/maturity redemption cash to RMA portfolios in proportion to eligible bond holdings; redemptions close the matching RMA positions. To use it locally, set `ROBINHOOD_MARKET_MODE=live`. Orders require `ROBINHOOD_TSE_TRADING_API_KEY`, a server-only key with the relevant stock and/or bond order access. Keep it separate from `ROBINHOOD_TSE_CUSTODY_API_KEY`, which is read-only and used to confirm deposit receipt and read settled bond cashflows. Without the trading key, stock and bond browsing works but order review stays blocked. Add the same server-only settings to the website host before enabling live trading there. See [bond cashflow handling](docs/terminal-bond-cashflows.md).

Bond positions use the `BOND` instrument kind in `TerminalPosition`. The bond migrations add that kind and change the position uniqueness key to include it. A read-only check on November 4, 2026 confirmed both migrations are recorded as applied on the Robinhood production Neon branch. Verify the configured database target and complete migration history again before applying any future migration.

Deposits still use the Treasury transfer path and wait for a read-only TSE custody cash-balance confirmation before RMA cash is credited. TSE may report receipt after its own polling delay, so the 5-second RMA poll keeps checking. See [the deposit routing notes](docs/treasury-deposit-routing.md). Crypto-related implementation remains in the codebase for future use, but crypto is not exposed in customer pages. UI Lab data is demonstration-only.
