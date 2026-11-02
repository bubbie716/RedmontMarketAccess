import type { NotificationDmPayload } from "@/lib/discord/notification-dm";
import { isDiscordLiveDeliveryDisabledAsync } from "@/lib/discord/discord-delivery-guard";
import { isDiscordTerminalDeliveryEnabled } from "@/lib/discord/discord-event-envelope";
import { isRobinhoodCustomerNotification } from "@/lib/discord/discord-event-registry";
import { getDiscordBotConfig } from "@/server/discord-embed.service";
import { assertLiveNotificationTransportAllowed } from "@/server/notification-test-transport";

type DmPayload = NotificationDmPayload;

async function createDmChannel(botToken: string, recipientId: string): Promise<string> {
  const response = await fetch("https://discord.com/api/v10/users/@me/channels", {
    method: "POST",
    headers: {
      Authorization: `Bot ${botToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ recipient_id: recipientId }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`DISCORD_DM_CHANNEL_ERROR:${response.status}:${detail.slice(0, 300)}`);
  }

  const data = (await response.json()) as { id?: string };
  if (!data.id) throw new Error("DISCORD_DM_CHANNEL_ERROR:missing_channel_id");
  return data.id;
}

async function postChannelMessage(
  botToken: string,
  channelId: string,
  body: Record<string, unknown>,
): Promise<string> {
  const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bot ${botToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`DISCORD_API_ERROR:${response.status}:${detail.slice(0, 300)}`);
  }

  const data = (await response.json()) as { id?: string };
  return data.id ?? "unknown";
}

export async function sendDiscordUserDm(
  discordUserId: string,
  payload: DmPayload,
): Promise<
  | { sent: true; messageId: string; channelId: string }
  | { sent: false; reason: "not_configured" | "platform_disabled" }
> {
  assertLiveNotificationTransportAllowed("sendDiscordUserDm");
  if (!isDiscordTerminalDeliveryEnabled()) return { sent: false, reason: "platform_disabled" };
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    return { sent: false, reason: "platform_disabled" };
  }
  const eventType = "eventType" in payload ? payload.eventType : undefined;
  if (!isRobinhoodCustomerNotification(eventType)) {
    return { sent: false, reason: "platform_disabled" };
  }
  const config = getDiscordBotConfig();
  if (!config) return { sent: false, reason: "not_configured" };

  const channelId = await createDmChannel(config.botToken, discordUserId);
  const messageId = await postChannelMessage(config.botToken, channelId, {
    embeds: [payload.embed],
    components: payload.components.length > 0 ? payload.components : undefined,
  });

  return { sent: true, messageId, channelId };
}

export async function sendDiscordNotificationDm(
  discordUserId: string,
  payload: NotificationDmPayload,
): Promise<
  | { sent: true; messageId: string }
  | { sent: false; reason: "not_configured" | "platform_disabled" }
> {
  return sendDiscordUserDm(discordUserId, payload);
}
