# Redmont Market Access Discord messages

The Redmont Market Access operator console has been removed. The staff bot lives in its own repository and connects to Discord through the Gateway. It does not require a public website endpoint or tunnel for slash commands. The website uses one Redmont Market Access bot configuration and never falls back to another product's bot.

## Configuration

Keep bot credentials and staff access settings in the standalone bot repository's .env (see its .env.example). Keep website OAuth settings in this repository's root .env (see the root .env.example). The website still has a temporary Discord integration for signup role grants and initial withdrawal queue messages, so those website settings remain separate until those actions move into the bot.

| Variable | Purpose |
| --- | --- |
| `ROBINHOOD_DISCORD_BOT_TOKEN` | Redmont Market Access bot token |
| `ROBINHOOD_DISCORD_APPLICATION_ID` | Discord application ID |
| `ROBINHOOD_DISCORD_GUILD_ID` | Only guild where staff commands are available |
| `ROBINHOOD_DISCORD_STAFF_USER_IDS` | Optional static staff user ID allowlist; owners can also grant staff access with `/give-admin` |
| `ROBINHOOD_DISCORD_OWNER_USER_IDS` | Direct Discord user ID allowlist for owner-only commands and staff access changes |
| `ROBINHOOD_DISCORD_STAFF_AUDIT_CHANNEL_ID` | Default operator audit channel |
| `ROBINHOOD_DISCORD_WITHDRAWALS_CHANNEL_ID` | Private staff channel; the website currently posts new withdrawal requests there |
| `ROBINHOOD_DISCORD_INVESTOR_ROLE_ID` | Investor role; the website currently grants it at signup and keeps its own copy |
| `ROBINHOOD_DISCORD_SECURITY_CHANNEL_ID` | Optional separate security channel; otherwise uses the staff audit channel |
| `ROBINHOOD_DISCORD_DELIVERY_CHANNEL_ID` | Optional separate delivery-failure channel; otherwise uses the staff audit channel |

Never put a bot token in browser code or reuse another product's bot token. Keep Redmont Market Access channel IDs within the Redmont Market Access community server.

## Sending behavior

- Shared message builders validate Discord message and embed limits before sending.
- Test and UI Lab environments simulate delivery and never call Discord.
- Automated customer and staff notifications use product-aware routing and premium embeds by default. The platform delivery control can silence live sends.
- Legacy outbox workers are disabled in this app; only the Redmont Market Access worker may claim rows.
- Unknown or non-Redmont Market Access customer events fail closed instead of being branded or delivered as Redmont Market Access.
- Staff commands are restricted to the RMA guild. Staff access comes from the static user ID list or the database-backed `ROBINHOOD_ADMIN` assignment managed by `/give-admin` and `/remove-admin`; owner-only actions remain restricted to owner IDs in the environment. Website sessions ignore this assignment. Command replies are ephemeral; the withdrawal queue channel must be private to RMA staff.
- The staff audit channel gets one plain-text line per command outcome and app audit event. Command lines include the command action and say “succeeded” or “attempted”; app-event lines describe what changed and include a supplied reason. Staff audit lines do not use embeds. Customer notifications may keep their existing embed format.
- All audit notifications, including command outcomes, app events, and delivery-failure notices, go to the main staff logs channel as plain text. A failed first send is not reported as final while a durable outbox retry is pending. The outbox row is created before the direct send and is marked sent only after that row exists, preventing a retry from duplicating a message that already arrived. Permanent staff-audit delivery failures are written once with the actor shown as System. If sending that failure notice also fails, it is recorded internally without generating another Discord warning. Duplicate suppression and intentionally disabled delivery do not create failure audit messages.
- Customer DM delivery failures are audited only when delivery cannot be retried or all retries are exhausted. A retryable first failure stays in the retry queue, and a final failure creates one plain-text staff notice rather than two overlapping notices.
- The staff-bot code is maintained in a separate repository. Run it from that repository with npm run dev; register or update guild commands there with npm run register-commands.

## Brand safety

Redmont Market Access embeds use a custom product label and green accent. The UI uses an original mark and does not ship third-party brand artwork.
