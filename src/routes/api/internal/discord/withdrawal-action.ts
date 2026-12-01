import { createFileRoute } from "@tanstack/react-router";
import { isSharedSecretValid } from "@/server/meridian-api";
import { processWithdrawalPayoutFromDiscord } from "@/server/terminal-meridian-flows.service";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/internal/discord/withdrawal-action")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.ROBINHOOD_DISCORD_BOT_TOKEN;
        const authorization = request.headers.get("authorization");
        const candidate = authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
        if (!isSharedSecretValid(candidate, expected)) {
          return json({ error: "Unauthorized." }, 401);
        }

        let body: Record<string, unknown>;
        try {
          body = await request.json() as Record<string, unknown>;
        } catch {
          return json({ error: "Invalid request body." }, 400);
        }
        const action = body.action;
        if (action !== "reject" && action !== "send" && action !== "send-meridian") {
          return json({ error: "Choose Reject, Send, or Send with Meridian." }, 400);
        }
        const actorDiscordId = typeof body.actorDiscordId === "string" ? body.actorDiscordId : "";
        const guildId = typeof body.guildId === "string" ? body.guildId : "";
        const interactionId = typeof body.interactionId === "string" ? body.interactionId : "";
        const channelId = typeof body.channelId === "string" ? body.channelId : "";
        const messageId = typeof body.messageId === "string" ? body.messageId : "";
        const requestId = typeof body.requestId === "string" ? body.requestId : "";
        const reason = typeof body.reason === "string" ? body.reason : "";
        if (!/^\d{16,22}$/.test(actorDiscordId) || !/^\d{16,22}$/.test(guildId) || !/^\d{16,22}$/.test(interactionId)) {
          return json({ error: "Invalid Discord interaction details." }, 400);
        }
        if (!/^\d{16,22}$/.test(channelId) || !/^\d{16,22}$/.test(messageId)) {
          return json({ error: "Invalid Discord message details." }, 400);
        }

        try {
          const result = await processWithdrawalPayoutFromDiscord({
            action,
            actorDiscordId,
            guildId,
            channelId,
            messageId,
            interactionId,
            requestId,
            reason,
          });
          return json({ ok: true, ...result });
        } catch (error) {
          const message = error instanceof Error ? error.message : "WITHDRAWAL_ACTION_FAILED";
          const status = message === "FORBIDDEN" ? 403
            : message === "BUSINESS_FIRM_NOT_FOUND" ? 409
              : message.includes("NOT_FOUND") ? 404
                : message.includes("ALREADY") || message.includes("REQUIRES_REVIEW") || message.includes("REQUIRES_TREASURY") || message.includes("FIRM_REQUIRED") ? 409
                  : message.includes("NOT_CONFIGURED") ? 503
                    : message.startsWith("BAD_REQUEST:") || message.startsWith("INVALID_") ? 400
                      : 500;
          const userMessage = message === "BUSINESS_FIRM_REQUIRED"
            ? "Set an in-game firm name in Business Account settings before retrying."
            : message === "BUSINESS_FIRM_NOT_FOUND"
              ? "Treasury could not find that in-game firm. Check the name in Business Account settings and retry."
              : message === "WITHDRAWAL_REQUIRES_TREASURY"
                ? "Business in-game withdrawals must use the Send button."
                : message === "WITHDRAWAL_REQUIRES_REVIEW"
                  ? "This older business withdrawal needs staff review before it can be sent safely."
                  : message.startsWith("BAD_REQUEST:")
                    ? message.slice("BAD_REQUEST:".length)
                    : message;
          return json({ error: userMessage }, status);
        }
      },
    },
  },
});
