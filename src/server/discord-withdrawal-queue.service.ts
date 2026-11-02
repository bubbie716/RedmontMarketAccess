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
  portfolioName: string;
  amount: string;
  createdAt: string;
}): Promise<boolean> {
  const config = getRmaDiscordBotConfig();
  if (!config.botToken || !config.withdrawalsChannelId) {
    console.warn("[discord withdrawal queue] Queue message skipped because channel or bot configuration is missing.");
    return false;
  }

  const content = [
    "**RMA withdrawal request · PENDING**",
    "Request: `" + input.requestId + "`",
    "Account: " + escapeDiscordText(input.discordUsername) + " · Discord ID `" + input.discordId + "`",
    "Minecraft: `" + escapeDiscordText(input.minecraftUsername) + "`",
    "Portfolio: " + escapeDiscordText(input.portfolioName),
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
                  label: "Mark paid",
                  custom_id: "rma-wd:" + input.requestId + ":paid",
                },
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
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[discord withdrawal queue] Queue message could not be sent.", {
      requestId: input.requestId,
      error,
    });
    return false;
  }
}

export async function markWithdrawalQueueMessageResolved(input: {
  channelId: string;
  messageId: string;
  requestId: string;
  action: "paid" | "reject";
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
            input.action === "paid" ? "**RMA withdrawal · PAID**" : "**RMA withdrawal · REJECTED**",
            "Request: `" + input.requestId + "` · " + escapeDiscordText(input.discordUsername),
            "Amount: $" + input.amount + " FLORIN",
          ].join("\n"),
          components: [],
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    return response.ok;
  } catch (error) {
    console.warn("[discord withdrawal queue] Resolved queue message could not be updated.", {
      requestId: input.requestId,
      error,
    });
    return false;
  }
}
