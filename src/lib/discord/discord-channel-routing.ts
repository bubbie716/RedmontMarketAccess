/**
 * Redmont Market Access Discord channel routing. Channels are selected by alert class and
 * never fall back to another product's bot or channel.
 */

import type { DiscordChannelClass, DiscordProductSource } from "@/lib/discord/discord-event-envelope";
import { isDiscordProductAwareRoutingEnabled } from "@/lib/discord/discord-event-registry";

export type DiscordChannelRouteResult =
  | { ok: true; channelId: string; routeKey: string }
  | { ok: false; reason: string; routeKey: string };

function readEnvChannel(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

export function terminalStaffAuditChannelId(): string | null {
  return readEnvChannel("ROBINHOOD_DISCORD_STAFF_AUDIT_CHANNEL_ID");
}

export function securityAlertChannelId(): string | null {
  return readEnvChannel("ROBINHOOD_DISCORD_SECURITY_CHANNEL_ID");
}

export function deliveryFailureChannelId(): string | null {
  return readEnvChannel("ROBINHOOD_DISCORD_DELIVERY_CHANNEL_ID");
}

/**
 * Resolve the Discord channel for a staff/security/delivery message.
 * Customer DMs do not use this (they are user DMs, not guild channels).
 */
export function resolveStaffDiscordChannel(input: {
  product: DiscordProductSource;
  channelClass: DiscordChannelClass;
}): DiscordChannelRouteResult {
  if (input.product !== "terminal") {
    return { ok: false, reason: "non_robinhood_product_refused", routeKey: "robinhood_guard" };
  }
  const channel =
    input.channelClass === "delivery_alert"
      ? deliveryFailureChannelId() ?? terminalStaffAuditChannelId()
      : input.channelClass === "security_audit"
        ? securityAlertChannelId() ?? terminalStaffAuditChannelId()
        : terminalStaffAuditChannelId();
  if (!channel) {
    return { ok: false, reason: "robinhood_staff_channel_not_configured", routeKey: "robinhood_staff_audit" };
  }
  return { ok: true, channelId: channel, routeKey: "robinhood_staff_audit" };
}
