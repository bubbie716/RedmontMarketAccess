# Redmont Market Access Authentication

Redmont Market Access uses a dedicated Discord OAuth application, PostgreSQL-backed sessions, and a separate `robinhood_session` cookie. Session cookies contain random bearer tokens; the database stores only their SHA-256 hashes. It does not use another product's single sign-on, banking credentials, or company memberships.

## Discord OAuth setup

1. Create or select a Discord application dedicated to this Redmont Market Access deployment.
2. Under OAuth2, register the exact callback URLs:
   - Local: `http://localhost:3000/api/auth/discord/callback`
   - LAN development (optional): `http://YOUR_LAN_IP:3000/api/auth/discord/callback`
   - Production: `https://YOUR_RMA_DOMAIN/api/auth/discord/callback`
3. Request only the `identify` scope.
4. Set `ROBINHOOD_DISCORD_CLIENT_ID`, `ROBINHOOD_DISCORD_CLIENT_SECRET`, and `ROBINHOOD_DISCORD_REDIRECT_URI` in the Redmont Market Access deployment environment.

Never reuse OAuth credentials from another product or Discord application. Secrets must remain server-side.

## Local development

1. Copy `.env.example` to `.env` and configure a new, dedicated PostgreSQL database plus unique session and OAuth secrets.
2. Generate the Prisma client with `npm run db:generate`.
3. Start the development server with `npm run dev` and open `http://localhost:3000`.
4. Sign in with Discord. The callback creates or updates a Redmont Market Access user and an HTTP-only session cookie. New accounts are taken to `/terminal` with the Terms of Service and Privacy Notice acceptance modal over the workspace before they can use it. The same `/terminal` modal is used when `/send-terms` requires prior users to accept an updated version. The modal records the accepted document version, exact content hash, acceptance time, Discord ID, and Minecraft account identifiers available at that time.

The application uses a dedicated Redmont Market Access-only Prisma schema and a consolidated baseline migration. The security migration hashes existing session tokens in place, preserving existing browser sessions, and adds the shared rate-limit buckets used in production. Apply pending migrations only to the verified Redmont Market Access database; never point this app at another product's database. Apply the security migration before deploying the code that reads hashed sessions and writes shared rate limits.

## Staff access

The web operator console has been removed, and website sessions do not receive admin tags or website admin access. Discord bot access is restricted to the RMA guild. Owners are set in `ROBINHOOD_DISCORD_OWNER_USER_IDS`; staff can use the optional static `ROBINHOOD_DISCORD_STAFF_USER_IDS` list or be granted bot staff access with `/give-admin`. `/remove-admin` revokes that database-backed bot access. These commands are owner-only; no Discord staff role is required.

## Route boundary

The `/terms` page and `/support` information page are public and available without signing in. Signed-in users must accept the current Terms and Privacy Notice version before continuing; the owner-only Discord `/send-terms` command advances the required version for all accounts. The customer workspace under `/terminal` requires sign-in. Discord OAuth endpoints and Redmont Market Access scheduled-job endpoints remain available. The operator workspace has been removed; other paths redirect to Redmont Market Access sign-in or the customer workspace.
