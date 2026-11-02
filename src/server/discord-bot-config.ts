import { isDatabaseConfigured, prisma } from "@/server/db";

function parseDiscordUserIds(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[,\s]+/)
      .map((value) => value.trim())
      .filter((value) => /^\d{16,22}$/.test(value)),
  );
}

export function getRmaDiscordBotConfig() {
  return {
    applicationId: process.env.ROBINHOOD_DISCORD_APPLICATION_ID?.trim() || null,
    guildId: process.env.ROBINHOOD_DISCORD_GUILD_ID?.trim() || null,
    botToken: process.env.ROBINHOOD_DISCORD_BOT_TOKEN?.trim() || null,
    investorRoleId: process.env.ROBINHOOD_DISCORD_INVESTOR_ROLE_ID?.trim() || null,
    withdrawalsChannelId:
      process.env.ROBINHOOD_DISCORD_WITHDRAWALS_CHANNEL_ID?.trim() || null,
    staffUserIds: parseDiscordUserIds(process.env.ROBINHOOD_DISCORD_STAFF_USER_IDS),
    ownerUserIds: parseDiscordUserIds(process.env.ROBINHOOD_DISCORD_OWNER_USER_IDS),
  };
}

export type RmaDiscordBotPermission = "owner" | "staff";

export async function getRmaDiscordBotPermission(
  actorDiscordId: string,
  guildId: string | null | undefined,
): Promise<RmaDiscordBotPermission | null> {
  const config = getRmaDiscordBotConfig();
  if (!config.guildId || guildId !== config.guildId) return null;
  if (config.ownerUserIds.has(actorDiscordId)) return "owner";
  if (config.staffUserIds.has(actorDiscordId)) return "staff";
  if (!/^\d{16,22}$/.test(actorDiscordId) || !isDatabaseConfigured()) return null;

  try {
    // This database tag grants bot staff access only; website sessions ignore it.
    const admin = await prisma.user.findFirst({
      where: {
        discordId: actorDiscordId,
        tags: { some: { tag: "ROBINHOOD_ADMIN" } },
      },
      select: { id: true },
    });
    return admin ? "staff" : null;
  } catch {
    return null;
  }
}
