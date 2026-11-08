# Run scheduled-trade checks from the Linux mini PC

The website exposes a protected `/api/cron/terminal-scheduled-trades` route. This systemd timer calls it every 30 seconds, so a due schedule is normally picked up within 30 seconds. The mini PC only triggers the route; the website performs the account checks and submits any eligible buy order to TSE. The route uses the same production `CRON_SECRET` and site URL as the Treasury poller.

This is separate from `rma-treasury-cron.timer`, which continues polling deposits every five seconds. Do not configure another scheduler for scheduled trades in Vercel or elsewhere, or the route may be called twice. Its database occurrence claims are idempotent, but there should still be one scheduler.

## 1. Push and deploy the website route

The production website must include `src/routes/api/cron/terminal-scheduled-trades.ts` and have `CRON_SECRET` configured. Push the website changes and wait for a successful Vercel deployment before enabling the timer.

## 2. Install the systemd files

On the mini PC, pull the website repository and install the runner. The existing `rma-cron` service account, `/etc/rma-treasury-cron.env`, and `/etc/rma-treasury-cron.secret` from the deposit-poller setup are reused:

```bash
cd ~/rma-web-cron
git pull --ff-only
sudo install -o root -g root -m 0755 deploy/systemd/rma-scheduled-trades-cron /usr/local/libexec/rma-scheduled-trades-cron
sudo install -o root -g root -m 0644 deploy/systemd/rma-scheduled-trades-cron.service /etc/systemd/system/rma-scheduled-trades-cron.service
sudo install -o root -g root -m 0644 deploy/systemd/rma-scheduled-trades-cron.timer /etc/systemd/system/rma-scheduled-trades-cron.timer
sudo systemctl daemon-reload
```

No website checkout, Node.js installation, extra environment variables, or database migration is needed on the mini PC. If the deposit poller has not been configured yet, follow [the Treasury poller setup](./mini-pc-treasury-cron.md) first so the shared environment and secret files exist.

Before the first live run, follow step 3 of the [Treasury poller guide](./mini-pc-treasury-cron.md) to verify the Vercel Production database target and inspect its migration history read-only. The scheduled-trade tables are part of the RMA baseline; this setup does not apply migrations. The endpoint writes run status and scheduled-order records to the configured RMA database.

## 3. Run the first check

The first service run calls the live endpoint and can submit any schedules already due, so review active schedules in the site before running it.

```bash
sudo systemctl start rma-scheduled-trades-cron.service
sudo journalctl -u rma-scheduled-trades-cron.service -n 20 --no-pager
```

A successful check logs counts for due, submitted, failed, skipped, and deferred schedules. A submitted schedule means TSE accepted the order; fills continue through the normal order-sync path.

## 4. Enable the timer

```bash
sudo systemctl enable --now rma-scheduled-trades-cron.timer
systemctl status rma-scheduled-trades-cron.timer
systemctl list-timers --all | grep rma-scheduled-trades-cron
```

To inspect later runs:

```bash
sudo journalctl -u rma-scheduled-trades-cron.service --since "15 minutes ago" --no-pager
```

To pause scheduled-trade execution without stopping deposit polling:

```bash
sudo systemctl disable --now rma-scheduled-trades-cron.timer
```
