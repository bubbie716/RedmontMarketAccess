import { isDiscordTestRuntime } from "@/lib/discord/discord-delivery-guard";
import { getRmaDiscordBotConfig } from "@/server/discord-bot-config";

export type DiscordGuildMembership = "member" | "not_member" | "unknown";

const MEMBERSHIP_CACHE_TTL_MS = 60_000;
const membershipCache = new Map<
  string,
  { membership: Exclude<DiscordGuildMembership, "unknown">; expiresAt: number }
>();

/** Check only the signed-in Discord user against the configured RMA guild. */
export async function getRmaDiscordGuildMembership(
  discordUserId: string,
): Promise<DiscordGuildMembership> {
  if (isDiscordTestRuntime()) return "unknown";

  const config = getRmaDiscordBotConfig();
  const userId = discordUserId.trim();
  if (
    !config.guildId ||
    !/^\d{16,22}$/.test(config.guildId) ||
    !config.botToken ||
    !/^\d{16,22}$/.test(userId)
  ) {
    return "unknown";
  }

  const cacheKey = `${config.guildId}:${userId}`;
  const now = Date.now();
  const cached = membershipCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.membership;

  let response: Response;
  try {
    response = await fetch(
      `https://discord.com/api/v10/guilds/${config.guildId}/members/${userId}`,
      {
        headers: { Authorization: `Bot ${config.botToken}` },
        signal: AbortSignal.timeout(5_000),
      },
    );
  } catch {
    return "unknown";
  }

  let membership: Exclude<DiscordGuildMembership, "unknown">;
  if (response.ok) membership = "member";
  else if (response.status === 404) membership = "not_member";
  else return "unknown";

  membershipCache.set(cacheKey, {
    membership,
    expiresAt: now + MEMBERSHIP_CACHE_TTL_MS,
  });
  return membership;
}
