/**
 * Shared Discord product role keys + config resolution (Phase 5).
 * Role IDs are authority — never resolve by Discord role name.
 */

import type { DiscordProductSource, DiscordTargetBot } from "@/lib/discord/discord-event-envelope";

export type DiscordProductRoleKey = "terminal_investor";

export type DiscordRoleAction = "grant" | "revoke" | "reconcile";

export type DiscordProductRoleConfig = {
  productRole: DiscordProductRoleKey;
  product: DiscordProductSource;
  targetBot: DiscordTargetBot;
  roleId: string;
  guildId: string;
  botTokenEnv: string;
  label: string;
};

function truthy(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

/** Master switch for grant/revoke/reconcile workers. Legacy grant-only path may still run when off. */
export function isDiscordRoleSyncEnabled(): boolean {
  return truthy(process.env.ROBINHOOD_DISCORD_ROLE_SYNC_ENABLED);
}

export function resolveTerminalInvestorRoleId(): string | null {
  return process.env.ROBINHOOD_DISCORD_INVESTOR_ROLE_ID?.trim() || null;
}

export function resolveProductRoleConfig(
  productRole: DiscordProductRoleKey,
): DiscordProductRoleConfig | null {
  const roleId = resolveTerminalInvestorRoleId();
  const guildId = process.env.ROBINHOOD_DISCORD_GUILD_ID?.trim();
  if (!roleId || !guildId) return null;
  return {
    productRole: "terminal_investor",
    product: "terminal",
    targetBot: "terminal",
    roleId,
    guildId,
    botTokenEnv: "ROBINHOOD_DISCORD_BOT_TOKEN",
    label: "Investor",
  };
}

export function botTokenForProductRole(config: DiscordProductRoleConfig): string | null {
  const token = process.env[config.botTokenEnv]?.trim();
  if (token) return token;
  return null;
}

export function roleEventTypeForAction(
  productRole: DiscordProductRoleKey,
  action: DiscordRoleAction,
): string {
  void productRole;
  const prefix = "TERMINAL_INVESTOR_ROLE";
  const suffix =
    action === "grant" ? "GRANTED" : action === "revoke" ? "REVOKED" : "RECONCILED";
  return `${prefix}_${suffix}`;
}

export function assertRoleOwnedByBot(
  productRole: DiscordProductRoleKey,
  targetBot: DiscordTargetBot,
): { ok: true } | { ok: false; reason: string } {
  const config = resolveProductRoleConfig(productRole);
  if (!config) return { ok: false, reason: "role_not_configured" };
  if (config.targetBot !== targetBot) {
    return { ok: false, reason: "cross_product_role_refused" };
  }
  return { ok: true };
}
