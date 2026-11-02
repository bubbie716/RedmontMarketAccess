import { createFileRoute } from "@tanstack/react-router";
import { sealJson } from "@/server/crypto";
import { buildDiscordAuthorizeUrl, getDiscordConfig, resolveDiscordRedirectUri } from "@/server/discord";
import {
  buildOAuthStateCookie,
  generateOAuthStateNonce,
} from "@/server/oauth-state";
import { loginErrorRedirect, redirectWithSetCookies } from "@/server/session";
import { enforceRateLimit } from "@/server/rate-limit.service";

export const Route = createFileRoute("/api/auth/discord")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const limited = await enforceRateLimit(request, "oauth-login", 30, 60_000);
        if (limited) return limited;

        const config = getDiscordConfig();
        if (!config) {
          return loginErrorRedirect(request, "oauth_not_configured");
        }

        const url = new URL(request.url);
        const requestedReturnTo = url.searchParams.get("redirect") ?? "/terminal";
        const returnTo =
          requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//")
            ? requestedReturnTo
            : "/terminal";
        const returnOrigin = url.origin;
        const redirectUri = resolveDiscordRedirectUri(request);
        if (!redirectUri) {
          return loginErrorRedirect(request, "oauth_callback_not_configured");
        }

        const nonce = generateOAuthStateNonce();
        const state = await sealJson({ returnTo, returnOrigin, nonce });
        if (!state) {
          return new Response("Sign-in configuration is unavailable.", { status: 503 });
        }
        const authorizeUrl = buildDiscordAuthorizeUrl(state, redirectUri, config.clientId);

        return redirectWithSetCookies(authorizeUrl, [
          buildOAuthStateCookie(nonce, url.host),
        ]);
      },
    },
  },
});
