import { getRmaDiscordBotConfig } from "@/server/discord-bot-config";

const DISCORD_MARKDOWN_CHARACTERS = new Set(["\\", "`", "*", "_", "{", "}", "[", "]", "(", ")", "<", ">", "#", "+", "-", ".", "!", "|", "~"]);

function escapeDiscordText(value: string): string {
  return [...value]
    .map((character) => (DISCORD_MARKDOWN_CHARACTERS.has(character) ? "\\" + character : character))
    .join("")
    .slice(0, 100);
}

export async function postWithdrawalQueueMessage(input: {
  requestId: string;
  discordId: string;
  discordUsername: string;
  minecraftUsername: string;
  payoutFirmName?: string | null;
  destination: "PLAYER" | "MERIDIAN";
  meridianAccountNumberLast4: string | null;
  portfolioName: string;
  amount: string;
  createdAt: string;
}): Promise<{ channelId: string; messageId: string } | null> {
  const config = getRmaDiscordBotConfig();
  if (!config.botToken || !config.withdrawalsChannelId) {
    console.warn("[discord withdrawal queue] Queue message skipped because channel or bot configuration is missing.");
    return null;
  }

  const content = [
    "**RMA withdrawal request · PENDING**",
    "Request: `" + input.requestId + "`",
    "Account: " + escapeDiscordText(input.discordUsername) + " · Discord ID `" + input.discordId + "`",
    "Minecraft account: `" + escapeDiscordText(input.minecraftUsername) + "`",
    "Portfolio: " + escapeDiscordText(input.portfolioName),
    input.destination === "MERIDIAN"
      ? "Destination: Meridian account · ending in " + (input.meridianAccountNumberLast4 ?? "????")
      : input.payoutFirmName
        ? "Destination: in-game firm · " + escapeDiscordText(input.payoutFirmName)
        : "Destination: Minecraft account",
    "Amount: $" + input.amount + " FLORIN",
    "Received: " + input.createdAt,
  ].join("\n");

  try {
    const response = await fetch(
      "https://discord.com/api/v10/channels/" +
        encodeURIComponent(config.withdrawalsChannelId) +
        "/messages",
      {
        method: "POST",
        headers: {
          authorization: "Bot " + config.botToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          content,
          components: [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 3,
                  label: "Send",
                  custom_id: "rma-wd:" + input.requestId + ":send",
                },
                ...(input.destination === "PLAYER" && input.payoutFirmName
                  ? []
                  : [{
                      type: 2,
                      style: 1,
                      label: "Send with Meridian",
                      custom_id: "rma-wd:" + input.requestId + ":send-meridian",
                    }]),
                {
                  type: 2,
                  style: 4,
                  label: "Reject",
                  custom_id: "rma-wd:" + input.requestId + ":reject",
                },
              ],
            },
          ],
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) {
      console.warn("[discord withdrawal queue] Queue message was not accepted by Discord.", {
        status: response.status,
        requestId: input.requestId,
      });
      return null;
    }
    const message = await response.json() as { id?: unknown };
    return typeof message.id === "string"
      ? { channelId: config.withdrawalsChannelId, messageId: message.id }
      : null;
  } catch (error) {
    console.warn("[discord withdrawal queue] Queue message could not be sent.", {
      requestId: input.requestId,
      error,
    });
    return null;
  }
}

export async function markWithdrawalQueueMessageResolved(input: {
  channelId: string;
  messageId: string;
  requestId: string;
  action: "paid" | "sent-meridian" | "pending" | "reject" | "cancelled";
  discordUsername: string;
  amount: string;
}): Promise<boolean> {
  const botToken = getRmaDiscordBotConfig().botToken;
  if (!botToken) return false;
  try {
    const response = await fetch(
      "https://discord.com/api/v10/channels/" +
        encodeURIComponent(input.channelId) +
        "/messages/" +
        encodeURIComponent(input.messageId),
      {
        method: "PATCH",
        headers: {
          authorization: "Bot " + botToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          content: [
            input.action === "pending"
              ? "**RMA withdrawal · PROCESSING**"
              : input.action === "reject"
                ? "**RMA withdrawal · REJECTED**"
                : input.action === "cancelled"
                  ? "**RMA withdrawal · CANCELLED BY USER**"
                  : input.action === "sent-meridian"
                    ? "**RMA withdrawal · SENT WITH MERIDIAN**"
                    : "**RMA withdrawal · PAID**",
            "Request: `" + input.requestId + "` · " + escapeDiscordText(input.discordUsername),
            "Amount: $" + input.amount + " FLORIN",
          ].join("\n"),
          components: [],
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) {
      console.warn("[discord withdrawal queue] Resolved queue message was not updated.", {
        status: response.status,
        requestId: input.requestId,
        action: input.action,
      });
    }
    return response.ok;
  } catch (error) {
    console.warn("[discord withdrawal queue] Resolved queue message could not be updated.", {
      requestId: input.requestId,
      error,
    });
    return false;
  }
}
