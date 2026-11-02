import { canAccessInternal } from "@/lib/auth/permissions";
import type { RobinhoodUser } from "@/lib/auth/types";
import { isDiscordTestRuntime } from "@/lib/discord/discord-delivery-guard";
import {
  DISCORD_SERVERS,
  type DiscordMessageDraft,
  type DiscordServerKey,
  type SendDiscordMessageResult,
} from "@/lib/discord/embed-types";
import { isValidDiscordChannelId, normalizeChannelId } from "@/lib/discord/embed-utils";
import { validateMessageDraft } from "@/lib/discord/embed-validation";
import { readCookie, getSessionCookieName } from "@/server/session";
import { loadUserBySessionToken } from "@/server/session.service";

// TODO: Add rate limiting per operator before production Discord sending.

type DiscordBotConfig = {
  botToken: string;
  guildId: string;
};

/** Redmont Market Access bot only; no other product credentials are read. */
export function getDiscordBotConfig(): DiscordBotConfig | null {
  const botToken = process.env.ROBINHOOD_DISCORD_BOT_TOKEN?.trim();
  const guildId = process.env.ROBINHOOD_DISCORD_GUILD_ID?.trim();
  if (!botToken || !guildId) return null;
  return { botToken, guildId };
}

export type DiscordServerConfig = {
  key: DiscordServerKey;
  label: string;
  configured: boolean;
};

function readCommunicationsBotToken(serverKey: DiscordServerKey): string | null {
  if (serverKey !== "terminal") return null;
  const server = DISCORD_SERVERS.find((item) => item.key === serverKey);
  if (!server) return null;
  const preferred = process.env[server.envKey]?.trim();
  if (preferred) return preferred;
  if (server.legacyEnvKey) {
    return process.env[server.legacyEnvKey]?.trim() || null;
  }
  return null;
}

/** Shared delivery helpers for Redmont Market Access customer and operator notifications. */
export function listDiscordServers(): DiscordServerConfig[] {
  return DISCORD_SERVERS.map((server) => ({
    key: server.key,
    label: server.label,
    configured: Boolean(readCommunicationsBotToken(server.key)),
  }));
}

export function isDiscordSendingConfigured(): boolean {
  return DISCORD_SERVERS.some((server) => Boolean(readCommunicationsBotToken(server.key)));
}

export function resolveChannelId(channelId: string): string {
  const normalized = normalizeChannelId(channelId);
  if (!isValidDiscordChannelId(normalized)) throw new Error("INVALID_CHANNEL");
  return normalized;
}

export async function requireRobinhoodAdminFromRequest(request: Request): Promise<RobinhoodUser> {
  const cookieHeader = request.headers.get("cookie");
  const token = readCookie(getSessionCookieName(), cookieHeader);
  if (!token) throw new Error("UNAUTHORIZED");

  const user = await loadUserBySessionToken(token);
  if (!user) throw new Error("UNAUTHORIZED");
  if (user.accountStatus === "frozen" || user.accountStatus === "restricted") {
    throw new Error("ACCOUNT_RESTRICTED");
  }
  if (!canAccessInternal(user)) throw new Error("FORBIDDEN");
  return user;
}

async function postDiscordMessage(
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
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`DISCORD_API_ERROR:${response.status}:${detail.slice(0, 300)}`);
  }

  const data = (await response.json()) as { id?: string };
  return data.id ?? "unknown";
}

export async function sendDiscordMessage(
  draft: DiscordMessageDraft,
): Promise<SendDiscordMessageResult> {
  const validation = validateMessageDraft(draft);
  if (!validation.valid) {
    return {
      ok: false,
      mode: "simulated",
      message: "Message validation failed.",
      validationErrors: validation.errors,
    };
  }

  const serverKey = draft.serverKey as DiscordServerKey;
  const channelId = resolveChannelId(draft.channelId);
  const content = draft.content.trim();
  const botToken = readCommunicationsBotToken(serverKey);
  const serverLabel =
    DISCORD_SERVERS.find((server) => server.key === serverKey)?.label ?? serverKey;

  // Communications stays available when the platform Discord kill switch is on.
  // Test/UI Lab runtimes still simulate only (never hit live Discord).
  if (isDiscordTestRuntime()) {
    return {
      ok: true,
      mode: "simulated",
      message: `Message validated. Discord live delivery disabled in test runtime.`,
    };
  }

  if (!botToken) {
    return {
      ok: true,
      mode: "simulated",
      message: `Message validated. ${serverLabel} bot token is not configured.`,
    };
  }

  const messageId = await postDiscordMessage(botToken, channelId, { content });

  return {
    ok: true,
    mode: "sent",
    message: `Message sent via ${serverLabel} bot.`,
    messageId,
  };
}

/** @deprecated Use sendDiscordMessage. */
export async function sendDiscordEmbed(
  draft: DiscordMessageDraft,
): Promise<SendDiscordMessageResult> {
  return sendDiscordMessage(draft);
}

export async function handleDiscordEmbedRequest(
  request: Request,
  draft: DiscordMessageDraft,
): Promise<SendDiscordMessageResult> {
  await requireRobinhoodAdminFromRequest(request);
  return sendDiscordMessage(draft);
}
