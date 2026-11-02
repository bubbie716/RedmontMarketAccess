# Redmont Market Access UI Lab

> **Preview only. Never enable in a production deployment.**

Set `VITE_UI_LAB_MODE=true` in a local `.env` and restart the dev server to preview the Redmont Market Access customer workspace with deterministic demonstration fixtures. The internal web operator console has been removed. The flag is explicitly rejected in production builds.

UI Lab is not a production auth or data mode. Server-side financial mutations remain gated and fixtures are not real market or portfolio data. Use a dedicated disposable database or no database; never point this preview at a shared/source database.

The allowed route surface is `/`, `/terminal/*`, Discord auth callbacks, and Redmont Market Access market cron endpoints. `/internal/*` redirects away; unrelated inherited routes also redirect away.

UI Lab fixtures are defined in `src/lib/auth/ui-lab.ts` and `src/lib/terminal/ui-lab/`. Do not treat fixture identities, market prices, orders, or portfolio balances as production records.
