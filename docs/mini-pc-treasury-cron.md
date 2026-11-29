# Run RMA deposit polling from the Linux mini PC

This moves the schedule for deposit polling off Vercel Hobby, whose cron jobs can run only once per day. The mini PC calls the protected production route every 5 seconds after each poll completes. Each request checks the Treasury feed and advances one queued deposit through its Treasury transfers and TSE balance confirmation. If TSE reports receipt later, subsequent polls keep checking without repeating either Treasury transfer. See [Vercel's cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing).

Keep the Discord bot deployment plan separate. This timer is a small systemd service for the website's Treasury poller; it does not run the bot or require a website checkout after installation.

Scheduled-trade execution uses a separate systemd timer and the same site URL and cron secret. See [the scheduled-trade timer guide](./mini-pc-scheduled-trades-cron.md).

## 1. Push the cron fix to GitHub

From the website repository on your Mac, commit and push the prepared changes:

```bash
git add README.md src/routes/api/cron/terminal-treasury-deposits.ts vercel.json docs/mini-pc-treasury-cron.md deploy/systemd
git commit -m "Move deposit polling schedule to mini PC"
git push origin main
```

This updates GitHub; it does not require an existing Vercel project.

## 2. Create the Vercel project

In Vercel, choose **Add New → Project**, import `bubbie716/RedmontMarketAccess`, and leave the Root Directory at the repository root. The every-minute `crons` entry has been removed from `vercel.json`, so the Hobby cron validation that blocked project creation should no longer apply.

Create the project. Then open **Project Settings → Environment Variables** and add the Production values from `.env.example` that the website needs: the RMA database URL, session secret, Discord sign-in settings, business and personal Treasury keys, the custodian player name, the exact TSE Treasury firm name, the TSE custody API key, `CRON_SECRET`, and the website-side Discord integration settings. The personal key must belong to the configured custodian player, and the TSE key must read the pooled custody account. Use the dedicated RMA database; keep secrets out of Git and chat. The optional retained crypto settings are not needed for public site setup.

Generate the cron secret on the mini PC:

```bash
openssl rand -hex 32
```

Set that exact value as Production `CRON_SECRET` in Vercel and store it on the mini PC in step 5. If Vercel already started the first deployment before you added environment variables, trigger a redeploy after adding them.

Wait for a successful production deployment and confirm the project has no Vercel Cron Job for `terminal-treasury-deposits`. If one appears, disable it before starting the mini PC timer so there is only one scheduler.

## 3. Verify the production database before starting polling

From the website repository on your Mac, link it to the Vercel project if needed by running `npx vercel link` and choosing Redmont Market Access.

Confirm in Vercel **Project Settings → Environment Variables** that the Production value for `ROBINHOOD_DATABASE_URL` points to the dedicated Redmont Market Access database. Do not paste the URL into chat or commit it.

Check the production migration history without applying migrations. Vercel CLI's `env run` supplies the selected project's Production variables to the command without writing them into a local environment file ([Vercel CLI documentation](https://vercel.com/docs/cli/env)):

```bash
npx vercel env run -e production -- npx prisma migrate status --schema prisma/robinhood/schema.prisma
```

First confirm this is the intended Redmont Market Access database and review its complete migration history. The deposit route needs `20261103010000_treasury_to_tse_deposit_routing`; this guide does not apply it. If it is pending or the history has any unexpected state, stop and reconcile the target/history before applying anything. After the migration is applied through the chosen deployment process, run the status command again and continue only when it is applied with no failed or unresolved migrations. The status command itself is read-only.

## 4. Copy the systemd files onto the mini PC

On the mini PC, clone the website repository so the three files under `deploy/systemd/` are available. No npm install or website build is needed:

```bash
systemd --version
python3 --version
git clone https://github.com/bubbie716/RedmontMarketAccess.git ~/rma-web-cron
cd ~/rma-web-cron
getent passwd rma-cron >/dev/null || sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin rma-cron
sudo install -d -o root -g root -m 0755 /usr/local/libexec
sudo install -o root -g root -m 0755 deploy/systemd/rma-treasury-cron /usr/local/libexec/rma-treasury-cron
sudo install -o root -g root -m 0644 deploy/systemd/rma-treasury-cron.service /etc/systemd/system/rma-treasury-cron.service
sudo install -o root -g root -m 0644 deploy/systemd/rma-treasury-cron.timer /etc/systemd/system/rma-treasury-cron.timer
```

If GitHub asks for authentication because this repository is private, sign in with your GitHub account on the mini PC, then rerun the clone command.

The timer uses systemd credentials (`LoadCredential`, available in systemd 247 and later; see the [systemd credential documentation](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#Credentials)) and the system Python 3 standard library. If the systemd version is below 247 or `python3` is missing, stop here so the setup can be adjusted for that server.

## 5. Add the website URL and secret on the mini PC

Set the environment file to the production website URL. Use the domain that serves the RMA site, with no trailing slash:

```bash
sudo install -o root -g root -m 0600 /dev/null /etc/rma-treasury-cron.env
sudo nano /etc/rma-treasury-cron.env
```

Enter this line in the editor and replace the example with the real site URL:

```text
RMA_SITE_URL=https://YOUR-RMA-DOMAIN
```

Save and exit. Then install the secret file:

```bash
sudo install -o root -g root -m 0600 /dev/null /etc/rma-treasury-cron.secret
sudo nano /etc/rma-treasury-cron.secret
```

Paste the same 64-character hexadecimal secret used for Vercel's Production `CRON_SECRET`, with no variable name or quotes, then save and exit.

## 6. Run once and inspect the result

Only do this after step 3 confirms the database target and migration history and the required deposit-routing migration has been applied. Starting this service calls the live poller. It may move in-game dollars from the RMA business Treasury to `prv8`, then from `prv8` to the configured TSE firm, and credit the matching RMA portfolio after the TSE balance confirms receipt. If TSE processes the transfer later, the 5-second poll keeps checking; it does not repeat the transfers. Verify the configured API keys and firm name before starting it.

When Paper Trading Mode is enabled, the poller skips customer deposit routing, portfolio credits, TSE transfers, and bond cashflows. It may read the RMA Treasury feed only when an explicit `/admin-deposit` instruction has no portfolio selected; a matching receipt is recorded as firm-held funds and audited without changing any portfolio balance.

```bash
sudo systemctl daemon-reload
sudo systemctl start rma-treasury-cron.service
sudo journalctl -u rma-treasury-cron.service -n 20 --no-pager
```

The log should say `RMA Treasury poll succeeded (checks=1, ...)` and include `meridianStatus`, `withdrawalAdvance`, and `staleWithdrawals`. If it reports an error or does not report success, do not enable the timer yet; check the Vercel production logs and correct the configuration first.

## 7. Enable the 5-second timer

```bash
sudo systemctl enable --now rma-treasury-cron.timer
systemctl status rma-treasury-cron.timer
systemctl list-timers --all | grep rma-treasury-cron
```

For later runs, view the service log with:

```bash
sudo journalctl -u rma-treasury-cron.service --since "15 minutes ago" --no-pager
```

The mini PC must stay powered on and connected to the internet. The timer runs shortly after boot and then 5 seconds after each poll completes, so runs do not overlap. If the mini PC is offline, polling resumes after it comes back online; the database cursor lets the poller continue through the Treasury feed.

To update an already-installed timer after pulling the latest website repository changes on the mini PC:

```bash
cd ~/rma-web-cron
git pull --ff-only
sudo install -o root -g root -m 0755 deploy/systemd/rma-treasury-cron /usr/local/libexec/rma-treasury-cron
sudo install -o root -g root -m 0644 deploy/systemd/rma-treasury-cron.timer /etc/systemd/system/rma-treasury-cron.timer
sudo systemctl daemon-reload
sudo systemctl restart rma-treasury-cron.timer
systemctl list-timers --all | grep rma-treasury-cron
```

To pause polling:

```bash
sudo systemctl disable --now rma-treasury-cron.timer
```
