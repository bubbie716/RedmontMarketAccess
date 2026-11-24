# Redmont Market Access — Project Handoff

Use this note when continuing RMA in a new ChatGPT Project/repository. It records decisions and current state; the application source remains the source of truth for implementation details. Never put `.env` values, Discord credentials, database URLs, or other secrets into the new repository or project instructions.

## Product overview

Redmont Market Access (RMA) is a fictional brokerage-style app for the Redmont role-play economy. Users sign in with Discord, link a Minecraft account for deposits, and manage personal portfolios. Use **Redmont**, **Dollars**, and **$** in customer-facing copy. This is an in-game product, not a real-world brokerage.

Redmont Market Access is being continued here as a standalone repository. The local Git repository is initialized on `main` but has no commits yet. No production deployment exists. The user has explicitly preferred local work without deployment; do not deploy unless they later ask.

## Product decisions to preserve

- **Fees:** one flat RMA fee of **2.5% per side** for every order. Do not add the TSE 0.1% fee to the customer charge or estimate. The estimate should show only the RMA fee. No maker/taker split, margin, or external equity transfer feature is planned now.
- **Cash:** reserve buying power when an order is placed. Cash transfers are only between portfolios owned by the same user and only move cash.
- **Crypto:** keep implementation in the codebase, but do not expose crypto pages, symbols, or links on the customer-facing site. Do not delete the retained crypto code unless asked.
- **Deposits:** the user enters an amount and receives `/db pay into RMA {amount}` to copy into Minecraft. Minecraft linking is verified once by sending a randomized amount from $0.01 to $10.00; a challenge lasts 15 minutes, and the modal has a one-use **Check now** action. Verification payments always credit the user's oldest active personal portfolio. Other incoming payments without an open matching deposit instruction go to the oldest active portfolio in the user's selected account (personal or business) when the payment is processed. Eligible payments route from RMA business Treasury to `prv8`, then from `prv8` personal Treasury to the configured TSE firm. RMA portfolio cash is credited only after the TSE custody balance reports the expected increase. TSE may report receipt after its own polling delay; RMA keeps checking the balance every 5 seconds, including after a flow moves to reconciliation.
- **Deposit polling:** use the 5-second transaction-feed poll; no Treasury webhook endpoint is needed. Different users may create instructions concurrently, while a database-backed lock serializes transfer routing across overlapping timer/manual polls. The poll checks that both Treasury keys and the TSE balance connection are available before accepting new deposit instructions. Definite transfer rejections affect only that flow; unclear transfer outcomes are held for reconciliation and are never retried automatically. A local process cannot run 24/7 when the machine/server is stopped; an always-on worker or scheduler is needed for continuous operation. Recheck the full route and cash credit end-to-end before relying on it.
- **Withdrawals:** requests are manual. Keep cash reserved while a request is pending; denying it must release the reservation. Staff must explicitly record when a manually approved payout is actually paid.
- **Scheduled trades:** buy schedules only; scheduled sell orders were removed.
- **Terms acceptance:** `/terms` contains the current Terms of Service and Privacy Notice. A signed-in user must accept the current document version before using the site. New signups and users prompted by the owner-only Discord `/send-terms` command land on `/terminal` with the acceptance modal over the workspace. The command advances the required version for all users, including prior accepters. Declining updated terms points users to the RMA Discord support ticket for account closure.

## Accepted UI direction

- Inter font system throughout; black text in light mode and white text in dark mode.
- Softened green and red colors. Buttons are pill-shaped across the site; menus remain conventional rather than pill-shaped.
- Larger brand/header, search placed beside the Redmont Market Access brand, compact rounded search field, and compact theme/account controls. Account control still says **Account**.
- The stock-data-unavailable message is a temporary shared header notice. It scrolls behind the sticky header and should disappear when market data becomes available. Duplicate notices were removed from Portfolio, Watchlist, and Activity.
- Home has a create-portfolio card the same size as portfolio cards. Deposit/Withdraw controls match the Trade button size. Deposit and withdrawal dialogs have portfolio switching.
- The former Orders page is **Activity**, with Orders, Scheduled, and Cash flow tabs. Home shows the latest **3** recent-activity items and a View all link. Transfers in home recent activity say “Transfer” and use a neutral amount; individual portfolio activity/cash flow retains directional transfer details.
- The site uses the supplied icon asset for logos; favicon uses the green-background version. Light-mode logo icon is black and dark-mode icon is white.

## Current application state

- Main customer routes are under `/terminal`: Home, Markets, Portfolio, Watchlist, and Activity. Customer routes require sign-in. `/terms` contains the current agreement, and public `/support` links to RMA account help and TSE market information. Both pages are available without signing in. Signed-in accounts are gated until they accept the current Terms and Privacy Notice version.
- The web operator console has been removed from active routing. Its prior route source is in `archive/internal-web-console/`; the generated route tree no longer includes it, and `/internal/*` redirects to the customer app. Backend services remain for the planned bot.
- The TSE adapter supports stock and bond market browsing, quotes and chart history, order previews, order submission/cancellation, and local fill/cash/position reconciliation. Bonds appear on the Markets page and have bond-specific security details, order-book-based market estimates, and holdings. Bond positions are keyed separately from stocks by instrument kind. The adapter stays fail-closed until `ROBINHOOD_MARKET_MODE=live`; customer order review requires the separate server-only `ROBINHOOD_TSE_TRADING_API_KEY` with permission for the requested instrument. The custody key remains read-only and separate. Open stock and bond orders are refreshed from TSE when a customer loads Home, Portfolio, Activity, or a security detail page. The mini-PC's existing 5-second cron route reads settled TSE custody account history, credits bond coupons and call/maturity redemptions proportionally to eligible RMA holdings, and closes RMA positions after redemption. Credits use existing cash ledger idempotency and appear as bond coupon/redemption activity. Unknown or unreconciled history entries fail closed. See `docs/terminal-bond-cashflows.md`.
- The bond migrations `20261104010000_add_bond_instrument_kind` and `20261104020000_distinguish_terminal_positions_by_kind` are recorded as applied. A read-only check on November 4, 2026 confirmed the Robinhood production Neon branch, `neondb` / `public`, and the complete migration history through both bond migrations. No migration was run during the bond-cashflow work. Verify the configured database target and complete migration history again before any future migration/database write.
- Deposit/withdraw dialogs and Minecraft linking have been iterated on. The Treasury-to-TSE route and durable transfer stages are implemented. The migration `20261103010000_treasury_to_tse_deposit_routing` is recorded as applied on the current RMA Neon branch. Configure business Treasury, personal Treasury for `prv8`, the exact TSE firm name, and the read-only TSE custody key. TSE balance-confirmation waits remain eligible for safe read-only checks after entering reconciliation; Treasury transfer POSTs are never repeated automatically. Retest the whole flow after the next deployment: link, deposit command, API detection, both transfers, delayed TSE balance confirmation, portfolio cash credit, modal state/close behavior, and unmatched payment routing.
- Build and lint passed after removing the internal pages. Build emits existing dependency/API deprecation notices. No tests were run for that route removal.

## Database and admin caveats

- The local `.env` points to a single Neon database branch. Neon labels that branch `production`, but the user clarified that there is no production deployment; do not infer deployment status from the branch name. Verify the target before future database writes or migrations.
- `$FTLCEO` was granted the `ROBINHOOD_ADMIN` tag in that database for bot staff access. Website sessions ignore this tag; it does not grant website admin access. The database originally had an older `UserTag` enum value (`TERMINAL_ADMIN`); `ROBINHOOD_ADMIN` was added directly and assigned. That enum alteration is **not recorded in a Prisma migration**. Reconcile migration history/schema before applying migrations or resetting anything.
- Environment variable, Prisma schema, and some source identifiers still use the legacy `ROBINHOOD_*` / `robinhood` names. Treat those as compatibility identifiers, not customer-facing copy. Avoid mass-renaming them as part of unrelated work.

## Discord bot plan

The bot replaces the web operator console. Keep it as a Discord interface over shared RMA services and ledger rules; do not duplicate balance, withdrawal, or trade logic in the bot.

### Planned commands

- `/maintenance on`, `/maintenance off`, `/maintenance status` (optional customer-facing message).
- `/give-admin` and `/remove-admin`.
- `/freeze` and `/unfreeze`.
- `/money-add` and `/money-remove` with target user, portfolio, amount, and mandatory reason.
- Added support commands: `/user-info`, `/withdrawals pending`, `/status`, and `/audit-search`.

Resolve Discord members by Discord member/ID and Minecraft users only by exact, verified linked username. If a target is missing or ambiguous, do not guess. Restrict commands to the RMA guild. Owners are configured by Discord user ID in the environment; staff may be configured there or granted/revoked database-backed bot access through `/give-admin` and `/remove-admin`. Those commands are owner-only. Money adjustments should be ledger entries with idempotency and available-cash checks, never direct balance overwrites.

Accepted Discord implementation details:

- Owner access uses the direct Discord user ID allowlist in `ROBINHOOD_DISCORD_OWNER_USER_IDS`. Staff access can use the optional static `ROBINHOOD_DISCORD_STAFF_USER_IDS` list or the database-backed `ROBINHOOD_ADMIN` assignment; `/give-admin` and `/remove-admin` manage that bot access. The website ignores the assignment. Do not require a Discord staff role.
- Slash command replies are ephemeral. Target-user inputs should use Discord autocomplete where practical.
- Account freeze and unfreeze actions are owner-allowlist only.
- `/maintenance on` and `/maintenance off` are owner-allowlist only; `/maintenance status` is available to staff. `on` can set an optional customer-facing message.
- `/money-add` and `/money-remove` are staff/owner commands. They require a target account, one of that account’s active portfolios, an amount, a reason, and explicit confirmation. They update available cash through the cash ledger and activity history in one transaction; removal cannot use reserved cash and cannot exceed available cash. The Discord interaction ID is the idempotency key, and the transaction includes an audit event.
- On creation of a new RMA account, attempt to grant the configured Investor role using `ROBINHOOD_DISCORD_INVESTOR_ROLE_ID`. A Discord role failure must not block RMA sign-in.
- Keep the existing withdrawal states `PENDING`, `PAID`, and `REJECTED`; do not add an `APPROVED` state. Denial releases reserved cash. Record `PAID` only after staff have actually sent the manual payout.
- For audited bot actions, always record the actor's Discord ID. Also record the actor's RMA user ID when that Discord ID is linked to an RMA account; otherwise record only the Discord ID.

The bot lives in its own repository and connects through Discord Gateway; it runs separately from the website and needs no public interactions endpoint or tunnel. It has its own environment file and can install and run without the website checkout. The bot repository vendors the RMA backend modules and Prisma schema it needs to preserve the existing cash, withdrawal, account-control, permissions, and audit behavior; keep these copies aligned with changes to the website services and schema. Its Linux deployment files use systemd and a GitHub Actions self-hosted runner that reacts to pushes to main. The runner and service still need to be installed on the Linux host; no deployment or database migration was performed while preparing the repository. The bot defines `/status`, `/user-info`, `/maintenance`, `/freeze`, `/unfreeze`, `/money-add`, `/money-remove`, `/give-admin`, `/remove-admin`, `/withdrawals`, `/audit-search`, and the owner-only `/send-terms` command. `/send-terms` advances the shared required Terms acceptance version so signed-in users must accept the current document on their next site visit; it does not DM users. User, portfolio, and withdrawal-request inputs use Discord autocomplete where practical, and replies are ephemeral. Maintenance changes, freeze/unfreeze, bot staff-access changes, and `/send-terms` are owner-only. Owners are environment-allowlisted; tagged staff receive standard staff commands only, and the website ignores these tags. Cash and staff-access changes require explicit confirmation. Cash adjustments use a single transaction for available-cash update, cash ledger entry, portfolio activity, and detailed audit event. Customer withdrawal requests reserve cash, write a durable audit event, and attempt to post a private queue message with Mark paid and Reject buttons; `/withdrawals pending` recovers the queue when a Discord message is missing. Decisions use atomic `PENDING` transitions; rejection releases reserved cash, while `PAID` requires an explicit payout-sent confirmation and is recorded only after staff confirm the manual payout was sent. The audit search returns event summaries and omits sensitive metadata. Freezing updates account status and pauses active schedules; it attempts to cancel open TSE orders and reports any that cannot be confirmed. Unfreezing leaves schedules paused. Fresh account-status/maintenance guards protect trade submission, scheduled trade creation/resumption/execution, withdrawals, and transfers. Deposit instructions and treasury deposit ingestion remain outside the maintenance gate. The guards fail closed if account or maintenance state cannot be read. The website still grants the Investor role at signup and posts initial withdrawal queue messages, so it currently needs its own copy of the bot token, guild, Investor role, and withdrawals channel settings. Move both Discord actions to the bot before removing those Discord settings from the website environment. Guild command registration has not been run and the bot has not been deployed. The audit-actor migration is applied on the configured Neon branch; bot audit events can persist Discord actor IDs.

Website audit coverage now includes signup, Minecraft account linking, detected and credited deposits, withdrawal requests and staff decisions, portfolio cash transfers, portfolio creation, scheduled-trade changes and execution outcomes, plus stock and internal crypto order lifecycle events. Audit rows are written with the business transaction where one exists, then sent to the RMA staff audit channel as one plain-text line with the Discord ID and a concise action/reason. The shared notification path no longer creates staff audit embeds.

All audit notifications—including command outcomes, app events, and delivery-failure notices—go to the main staff logs channel as plain text. Staff-audit send failures are not treated as final while a durable outbox retry is pending. The outbox row is created before direct delivery and the matching idempotency key is marked sent afterward, preventing delayed duplicate posts. A permanent delivery failure is recorded once as a System event; if that failure notice also cannot be sent, it is recorded internally without generating another Discord warning. Duplicate suppression and deliberate delivery pauses do not create failure audit rows. Customer DM failures are audited only when they are permanent or retries are exhausted; one final failure creates one staff notice.

There is no account-unlink operation to audit. Withdrawal handling keeps the accepted `PENDING`, `PAID`, and `REJECTED` states; it has no separate approval event, and `PAID` records the confirmed manual payout. Stock order placement, cancellation, rejection, immediate fills, and later fills discovered through server-side order reads are recorded through the shared order and ledger path. Public crypto routes remain hidden.

### Withdrawal queue

Send requests to a private staff-only channel. The message should identify the user, portfolio, amount, request ID, and time. Use one-time, atomic decisions so two staff members cannot process the same request. **Deny** releases reserved cash. Staff record **Paid** only after the manual payout has actually been sent. Keep a `/withdrawals pending` view so the work queue is recoverable if a Discord message is lost. Use only the existing `PENDING`, `PAID`, and `REJECTED` states; do not introduce a separate approval state.

### Freeze and maintenance behavior

- Freeze blocks new trades, withdrawals, and transfers in server-side services, not only in Discord. The owner command cancels open orders where the market adapter supports it and pauses active schedules so they cannot execute after the freeze. Report failed cancellations for staff review. Keep deposits processing; credited funds remain locked until unfreeze. Unfreezing does not resume schedules automatically.
- Maintenance should block new trades, transfers, and withdrawal requests while leaving deposit ingestion active so incoming money is not lost.
- When either maintenance scope is enabled, customer page requests redirect to `/maintenance`, which shows the configured customer-facing message. Discord sign-in stays available; signed-out users can sign in from the maintenance page and are then redirected according to their Discord ID. Only IDs in `ROBINHOOD_MAINTENANCE_STAFF_DISCORD_IDS` can use the website and submit trades, transfers, and withdrawal requests during maintenance; normal frozen/restricted account checks still apply. Discord OAuth and scheduled job endpoints remain available.

### Audit requirements

Every staff command attempt—including unauthorized attempts, failures, and successes—must be recorded. App-event coverage is described above; preserve the accepted rule that no distinct withdrawal approval state is added.

Write the durable audit event to the database first. Keep detailed actor, target, timestamp, reason, portfolio/order/request IDs, amount/currency where relevant, and outcome in the database. Discord command and app-event audits use one short plain-text line with the actor name and Discord ID, the action, what changed, and the supplied reason when present. Command lines say “succeeded” for successful commands and “attempted” for denied or failed commands. Do not send a separate notification for the initial attempt or use embeds. Never log passwords, tokens, or verification codes. The project audit writer and Discord bridge are `src/server/audit.service.ts` and `src/lib/staff-audit/audit-log-discord-bridge.ts`.

### Build sequence

1. Confirm database/migration state and bot guild/role IDs; define owner/staff permission tiers.
2. Centralize audit events and shared server-side checks for freeze/maintenance.
3. Add staff commands and review/confirmation UX for money/admin actions.
4. Add the private withdrawal queue with approve, deny, and mark-paid states.
5. Add health and log-search commands, then test in a private Discord test server before any live enablement.

## Master RMA action plan

Preserve this overall product plan and its order. Keep the Discord bot plan as a separate implementation plan; do not substitute one for the other. No completion statuses are inferred here.

1. Finish the operator workflow for manually processing withdrawals, with suitable logs and controls.
2. Ensure deposit polling runs continuously in the hosted environment at the agreed interval.
3. Finish the TSE connection so market data and trading are available.
4. Fix remaining functional bugs, especially around cash balances, deposit status, and withdrawal requests.
5. Continue UI polish, with a specific focus on redesigning the skeleton loaders so they look clean and intentional.

Earlier revisions marked item 1 complete and inserted deposit/withdrawal modal UI between items 1 and 2. The user emphasized that all other items remain unchanged; this handoff preserves the current five-item plan as supplied.

## Existing documentation to revisit

- `README.md` now reflects that the web operator console is gone and crypto is not public-facing.
- `docs/terminal-crypto-operations.md` and `docs/terminal-crypto-disaster-recovery.md` still refer to old `/internal/terminal/crypto` pages. Those web instructions are stale; retain relevant accounting/runbook information but rewrite the operator steps for the future bot when its command flow is implemented.

## New-project startup prompt

> Read `PROJECT_HANDOFF.md`, `README.md`, and the project docs before making changes. Continue Redmont Market Access as a standalone repo. Preserve the accepted product decisions and keep the old master product action plan separate from the Discord bot plan. The internal web console is removed; staff operations are moving to Discord. Work locally and do not deploy unless I explicitly ask. Do not expose crypto publicly. Before any database write or migration, verify the current target and migration history. Start by reviewing the repository state and tell me what you think the next concrete step should be.
