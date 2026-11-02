import { getRmaDiscordBotPermission } from "@/server/discord-bot-config";
import { isDatabaseConfigured, prisma } from "@/server/db";

export async function searchRmaAuditFromDiscord(input: {
  actorDiscordId: string;
  guildId: string | undefined;
  query: string;
  limit?: number;
}): Promise<Array<{
  createdAt: string;
  action: string;
  description: string;
  actorDiscordId: string | null;
  actorUsername: string | null;
  targetUserId: string | null;
  targetDiscordId: string | null;
  targetUsername: string | null;
  entityId: string | null;
}>> {
  if (!(await getRmaDiscordBotPermission(input.actorDiscordId.trim(), input.guildId))) {
    throw new Error("FORBIDDEN");
  }
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");
  const query = input.query.trim();
  if (!query || query.length > 100) throw new Error("BAD_REQUEST:Enter a search term up to 100 characters.");

  const limit = Math.min(Math.max(input.limit ?? 8, 1), 10);
  const rows = await prisma.auditLog.findMany({
    where: {
      OR: [
        { action: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
        { entityId: { contains: query, mode: "insensitive" } },
        { actorDiscordId: { startsWith: query } },
        { targetUserId: { contains: query, mode: "insensitive" } },
        { actor: { discordUsername: { contains: query, mode: "insensitive" } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      createdAt: true,
      action: true,
      description: true,
      actorDiscordId: true,
      actor: { select: { discordUsername: true } },
      targetUserId: true,
      entityId: true,
    },
  });
  const targetIds = [...new Set(rows.map((row) => row.targetUserId).filter((id): id is string => Boolean(id)))];
  const targets = targetIds.length
    ? await prisma.user.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, discordId: true, discordUsername: true },
      })
    : [];
  const targetsById = new Map(targets.map((target) => [target.id, target]));

  return rows.map((row) => {
    const target = row.targetUserId ? targetsById.get(row.targetUserId) : undefined;
    return {
      createdAt: row.createdAt.toISOString(),
      action: row.action,
      description: row.description,
      actorDiscordId: row.actorDiscordId,
      actorUsername: row.actor?.discordUsername ?? null,
      targetUserId: row.targetUserId,
      targetDiscordId: target?.discordId ?? null,
      targetUsername: target?.discordUsername ?? null,
      entityId: row.entityId,
    };
  });
}
