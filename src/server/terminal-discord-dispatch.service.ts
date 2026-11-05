/**
 * Redmont Market Access Discord delivery for staff and operator alerts.
 * Customer DMs use the dedicated user-DM dispatcher.
 */

import type { DiscordChannelClass, DiscordProductSource } from "@/lib/discord/discord-event-envelope";
import {
  isDiscordLiveDeliveryDisabled,
  isDiscordLiveDeliveryDisabledAsync,
} from "@/lib/discord/discord-delivery-guard";
import { isDiscordTerminalDeliveryEnabled } from "@/lib/discord/discord-event-envelope";
import { resolveStaffDiscordChannel } from "@/lib/discord/discord-channel-routing";
import { sanitizeStaffAuditDetails } from "@/lib/staff-audit/staff-audit-privacy";

function logDispatch(message: string, meta?: Record<string, unknown>): void {
  if (isDiscordLiveDeliveryDisabled()) return;
  console.info(`[terminal-dispatch] ${message}`, meta ?? {});
}

export type TerminalBotConfig = {
  botToken: string;
  guildId: string;
  applicationId: string | null;
};

/** Dedicated Redmont Market Access bot credentials. */
export function getTerminalDiscordBotConfig(): TerminalBotConfig | null {
  const botToken = process.env.ROBINHOOD_DISCORD_BOT_TOKEN?.trim();
  const guildId = process.env.ROBINHOOD_DISCORD_GUILD_ID?.trim();
  if (!botToken || !guildId) return null;
  return {
    botToken,
    guildId,
    applicationId: process.env.ROBINHOOD_DISCORD_APPLICATION_ID?.trim() || null,
  };
}

export function isTerminalDiscordConfigured(): boolean {
  return getTerminalDiscordBotConfig() !== null;
}

export type TerminalDispatchOptions = {
  product?: DiscordProductSource;
  channelClass?: DiscordChannelClass;
  channelId?: string;
  embed?: Record<string, unknown>;
  components?: Record<string, unknown>[];
};

function resolveTerminalChannel(options?: TerminalDispatchOptions): {
  channelId: string | null;
  reason?: string;
  routeKey?: string;
} {
  const product = options?.product ?? "terminal";
  if (product !== "terminal") {
    return {
      channelId: null,
      reason: "terminal_refuses_non_terminal_product",
      routeKey: "terminal_guard",
    };
  }

  if (options?.channelClass === "customer_dm") {
    return {
      channelId: null,
      reason: "terminal_refuses_customer_dm",
      routeKey: "terminal_guard",
    };
  }

  if (options?.channelId?.trim()) {
    return { channelId: options.channelId.trim(), routeKey: "explicit" };
  }

  const route = resolveStaffDiscordChannel({
    product: "terminal",
    channelClass: options?.channelClass ?? "staff_ops",
  });
  if (!route.ok) {
    return { channelId: null, reason: route.reason, routeKey: route.routeKey };
  }
  return { channelId: route.channelId, routeKey: route.routeKey };
}

function redactTerminalContent(content: string): string {
  const sanitized = sanitizeStaffAuditDetails(content);
  return (sanitized ?? content).slice(0, 2000);
}

async function postChannelTextMessage(
  botToken: string,
  channelId: string,
  content: string,
  options?: { embed?: Record<string, unknown>; components?: Record<string, unknown>[] },
): Promise<string> {
  const body: Record<string, unknown> = {
    content: redactTerminalContent(content),
    allowed_mentions: { parse: [] },
  };
  if (options?.embed && Object.keys(options.embed).length > 0) {
    body.embeds = [options.embed];
  }
  if (options?.components && options.components.length > 0) {
    body.components = options.components;
  }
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

  // Discord has accepted the message once it returns a successful status.
  // Parsing the optional response body must not turn a delivered message into
  // a reported failure, which can create a misleading alert or duplicate retry.
  const data = (await response.json().catch(() => ({}))) as { id?: string };
  return data.id ?? "unknown";
}

export async function dispatchTerminalStaffMessage(
  content: string,
  options?: TerminalDispatchOptions,
): Promise<{ sent: boolean; via: "direct" | "bot" | "none"; reason?: string }> {
  if (!isDiscordTerminalDeliveryEnabled()) {
    return { sent: false, via: "none", reason: "robinhood_delivery_disabled" };
  }
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    return { sent: false, via: "none", reason: "disabled" };
  }

  const resolved = resolveTerminalChannel(options);
  if (!resolved.channelId) {
    return { sent: false, via: "none", reason: resolved.reason ?? "channel_not_configured" };
  }

  const config = getTerminalDiscordBotConfig();
  if (config) {
    try {
      const messageId = await postChannelTextMessage(config.botToken, resolved.channelId, content, {
        embed: options?.embed,
        components: options?.components,
      });
      logDispatch("direct delivery sent", {
        messageId,
        channelId: resolved.channelId,
        routeKey: resolved.routeKey,
      });
      return { sent: true, via: "direct" };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logDispatch("direct delivery failed", { error: message });
    }
  } else {
    logDispatch("direct delivery skipped — Terminal bot not configured");
  }

  return {
    sent: false,
    via: "none",
    reason: config ? "delivery_failed" : "terminal_bot_not_configured",
  };
}

/** Used by Terminal bot gateway fallback — posts with Terminal token only. */
export async function deliverTerminalStaffToDiscordChannel(
  content: string,
  channelId?: string,
): Promise<{ sent: boolean; reason?: string }> {
  if (!isDiscordTerminalDeliveryEnabled()) {
    return { sent: false, reason: "robinhood_delivery_disabled" };
  }
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    return { sent: false, reason: "disabled" };
  }

  const resolved = resolveTerminalChannel(
    channelId ? { channelId } : { product: "terminal", channelClass: "staff_ops" },
  );
  if (!resolved.channelId) {
    return { sent: false, reason: resolved.reason ?? "channel_not_configured" };
  }

  const config = getTerminalDiscordBotConfig();
  if (!config) return { sent: false, reason: "terminal_bot_not_configured" };

  try {
    await postChannelTextMessage(config.botToken, resolved.channelId, content);
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { sent: false, reason: message };
  }
}

/** Test/ops helper — expose channel resolution without sending. */
export function resolveTerminalDispatchChannelForTests(
  options?: TerminalDispatchOptions,
): { channelId: string | null; reason?: string; routeKey?: string } {
  return resolveTerminalChannel(options);
}
