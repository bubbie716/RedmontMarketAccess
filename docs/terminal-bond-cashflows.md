# Bond coupons and redemptions

RMA reads settled entries from the pooled TSE custody account's read-only `GET /api/v1/account/history` endpoint during the existing 5-second mini-PC cron run. It does not send a TSE transfer or change the TSE account. The custody key is also checked against `GET /api/v1/account/portfolio` before history is processed.

Recognized coupon, call, maturity, and redemption entries are credited to the RMA portfolios that held the bond at the entry timestamp. RMA rebuilds each portfolio's bond quantity and cost basis from its order fills and earlier redemption activity, then splits the TSE cash amount by held units. Any fractional cents are assigned deterministically so allocations total exactly to the TSE amount.

Each portfolio receives a posted `DIVIDEND` cash ledger entry and activity row. A call or maturity redemption also removes the redeemed units from the local bond position and records realized gain or loss. The cash ledger idempotency key is derived from the TSE event ID when present, otherwise from the event's type, symbol, timestamp, amount, and quantity. Cash, activity, position, and audit records are committed together. Successful credits write the existing plain-text staff audit event.

The TSE OpenAPI document does not define the response schema or exact event names for account history. RMA therefore accepts only rows with a recognizable coupon/redemption type, bond symbol, positive cash amount, and valid timestamp. Unknown entries are ignored. If RMA cannot reconcile the fill history to the current bond position, the event is held without crediting it. The poll reads 100 rows per request and stores a private account-history boundary in the existing platform settings table; it reads older pages after an outage until it reaches the prior boundary (up to 20 pages in one run).

No schema migration or database write is required for this feature; it uses the existing bond positions, portfolio activity, cash ledger, and audit tables.
