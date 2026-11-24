# RMA Treasury deposit routing

RMA continues to discover deposits through the protected Treasury transaction-feed poller. The mini PC calls the website cron route every 5 seconds; there is no public webhook endpoint. This is at most 12 runs per minute, below the DemocracyCraft personal-key `/auth/me` limit of 30 requests per minute.

Different users can create deposit instructions at the same time. The poller advances one new Treasury transfer at a time before revisiting older TSE balance waits, so a delayed pooled-balance update does not hold later deposits before transfer. A database-backed lock prevents overlapping timer and manual checks from issuing parallel Treasury transfers.

For each eligible incoming player payment, the server:

1. Records the Treasury posting and resolves the verified Minecraft account and destination portfolio. Matching open deposit instructions still select their portfolio; otherwise the payment goes to the oldest active portfolio in the user's selected account (personal or business) when the payment is processed. Minecraft account-verification payments are an exception and always credit the user's oldest active personal portfolio.
2. Uses the RMA business Treasury key to transfer the amount from RMA to the configured custodian player (default `prv8`).
3. Uses a personal Treasury key owned by that same player to transfer the amount to the configured TSE firm.
4. Reads the TSE account's `CASH` balance before and after the personal Treasury transfer. The TSE API is only queried; it does not receive or initiate deposits.
5. Credits the RMA portfolio cash ledger only after the TSE account reports the expected increase.

Minecraft verification payments use the same route and are credited to the oldest active personal portfolio, regardless of the currently selected account. An incoming payment without a verified RMA account or active verification challenge remains unmatched, as before.

## Environment

Configure these values on the website runtime (and locally when running the development poller):

- `ROBINHOOD_TREASURY_BUSINESS_API_KEY`: RMA business-scoped Treasury key.
- `ROBINHOOD_TREASURY_PERSONAL_API_KEY`: personal key for the custodian player. The server checks that its owner UUID matches the configured custodian.
- `ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME`: player receiving business transfers; defaults to `prv8`.
- `ROBINHOOD_TREASURY_TSE_FIRM_NAME`: exact Treasury firm name that receives the personal transfer. This must be configured before deposits are enabled.
- `ROBINHOOD_TSE_CUSTODY_API_KEY`: TSE API key for the account holding the pooled deposit balance.
- `ROBINHOOD_TSE_CUSTODY_ACCOUNT_ID`: optional expected account ID used to detect an incorrectly configured TSE key.
- `ROBINHOOD_TREASURY_API_BASE_URL` and `ROBINHOOD_TSE_API_BASE_URL`: optional API base URL overrides.

Do not put any key in Git or in customer-facing code. The customer UI only shows the deposit command and its processing status.

## Failure handling

- New deposit commands are unavailable until the business Treasury, personal Treasury, and TSE balance-read connections are configured and responding, and the target TSE firm is verified.
- A definite Treasury rejection fails only that deposit flow.
- A timeout, server error, or interrupted transfer attempt is marked for reconciliation. Transfer POSTs are never retried automatically because the result may be unclear.
- If the TSE `CASH` balance has not increased after five minutes, the flow enters reconciliation. The 5-second poll continues read-only balance checks for that flow; when TSE later reports the increase, RMA credits the portfolio. If multiple already-sent transfers share the same pre-transfer balance snapshot, RMA waits for their combined increase before crediting any of them. Treasury transfer POSTs are never repeated.
- If the TSE balance endpoint is unavailable, no RMA credit is made until a later check succeeds. An unclear Treasury transfer result remains in reconciliation and is never retried blindly.
- Feed polling remains the recovery mechanism for missed checks. Its cursor is advanced only after incoming postings have been durably handled, and posting IDs deduplicate repeated feed pages.

The migration adding durable transfer stages is at `prisma/robinhood/migrations/20261103010000_treasury_to_tse_deposit_routing`. It is recorded as applied on the current RMA Neon branch. Verify the intended target and migration history again before any future database migration.
