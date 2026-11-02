/**
 * Phase 8 — Discord bot/channel configuration readiness (no secret values exposed).
 */

import {
  deliveryFailureChannelId,
  terminalStaffAuditChannelId,
  securityAlertChannelId,
} from "@/lib/discord/discord-channel-routing";
import { isDiscordTerminalDeliveryEnabled } from "@/lib/discord/discord-event-envelope";
import { isDiscordProductAwareRoutingEnabled } from "@/lib/discord/discord-event-registry";
import { isDiscordProductPremiumEmbedsEnabled } from "@/lib/discord/discord-product-notification-templates";
import { isDiscordLiveDeliveryDisabled } from "@/lib/discord/discord-delivery-guard";
import type { DiscordTargetBot } from "@/lib/discord/discord-event-envelope";

export type DiscordReadinessState =
  | "available"
  | "disabled"
  | "not_configured"
  | "blocked";

export type DiscordBotReadiness = {
  bot: DiscordTargetBot;
  productLabel: string;
  state: DiscordReadinessState;
  deliveryEnabled: boolean;
  reasons: string[];
  channels: {
    staffAudit: boolean;
    securityAlert?: boolean;
    deliveryFailure?: boolean;
  };
};

export type DiscordPlatformReadiness = {
  /** False when the platform admin kill switch has silenced bot delivery. */
  platformDeliveryEnabled: boolean;
  productAwareRouting: boolean;
  outboxDualWrite: boolean;
  productPremiumEmbeds: boolean;
  roleSyncEnabled: boolean;
  bots: DiscordBotReadiness[];
  crossRoutingWarnings: string[];
};

function envPresent(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function isRoleSyncEnabled(): boolean {
  const raw = process.env.ROBINHOOD_DISCORD_ROLE_SYNC_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes";
}

function isOutboxDualWriteEnabled(): boolean {
  const raw = process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes";
}

function terminalBotConfigured(): boolean {
  return envPresent("ROBINHOOD_DISCORD_BOT_TOKEN") && envPresent("ROBINHOOD_DISCORD_GUILD_ID");
}

function readinessForBot(input: {
  bot: DiscordTargetBot;
  productLabel: string;
  configured: boolean;
  deliveryEnabled: boolean;
  staffChannel: boolean;
  securityAlert?: boolean;
  deliveryFailure?: boolean;
  blockedReasons?: string[];
}): DiscordBotReadiness {
  const reasons: string[] = [...(input.blockedReasons ?? [])];
  if (!input.configured) reasons.push("bot_credentials_missing");
  if (input.deliveryEnabled && !input.staffChannel) {
    reasons.push("staff_audit_channel_missing");
  }
  let state: DiscordReadinessState = "available";
  if (!input.deliveryEnabled) {
    state = "disabled";
  } else if (!input.configured) {
    state = "not_configured";
  } else if (reasons.includes("staff_audit_channel_missing")) {
    state = "blocked";
  } else if (input.blockedReasons?.length) {
    state = "blocked";
  }

  return {
    bot: input.bot,
    productLabel: input.productLabel,
    state,
    deliveryEnabled: input.deliveryEnabled,
    reasons: [...new Set(reasons)],
    channels: {
      staffAudit: input.staffChannel,
      securityAlert: input.securityAlert,
      deliveryFailure: input.deliveryFailure,
    },
  };
}

/** Safe configuration snapshot — never includes token values. */
export function getDiscordPlatformReadiness(): DiscordPlatformReadiness {
  const terminalChannel = Boolean(terminalStaffAuditChannelId());
  const security = Boolean(securityAlertChannelId());
  const delivery = Boolean(deliveryFailureChannelId());
  const deliveryEnabled = isDiscordTerminalDeliveryEnabled();
  const bots: DiscordBotReadiness[] = [
    readinessForBot({
      bot: "terminal",
      productLabel: "Redmont Market Access",
      configured: terminalBotConfigured(),
      deliveryEnabled,
      staffChannel: terminalChannel,
      securityAlert: security || terminalChannel,
      deliveryFailure: delivery || terminalChannel,
      blockedReasons:
        deliveryEnabled && !terminalChannel
          ? ["robinhood_delivery_enabled_without_staff_channel"]
          : [],
    }),
  ];

  return {
    platformDeliveryEnabled: !isDiscordLiveDeliveryDisabled(),
    productAwareRouting: isDiscordProductAwareRoutingEnabled(),
    outboxDualWrite: isOutboxDualWriteEnabled(),
    productPremiumEmbeds: isDiscordProductPremiumEmbedsEnabled(),
    roleSyncEnabled: isRoleSyncEnabled(),
    bots,
    crossRoutingWarnings: [],
  };
}

/** Never report healthy when state is blocked/not_configured. */
export function isBotReadinessHealthy(bot: DiscordBotReadiness): boolean {
  return bot.state === "available" || bot.state === "disabled";
}
