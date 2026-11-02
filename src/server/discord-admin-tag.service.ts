import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { getRmaDiscordBotConfig } from "@/server/discord-bot-config";
import { isDatabaseConfigured, prisma } from "@/server/db";

function requireOwner(actorDiscordId: string): void {
  if (!getRmaDiscordBotConfig().ownerUserIds.has(actorDiscordId)) {
    throw new Error("FORBIDDEN");
  }
}

export async function setRmaAdminTagFromDiscord(input: {
  action: "give-admin" | "remove-admin";
  actorDiscordId: string;
  targetUserId: string;
  reason: string;
}): Promise<{
  action: "give-admin" | "remove-admin";
  changed: boolean;
  targetDiscordId: string;
  targetDiscordUsername: string;
}> {
  const actorDiscordId = input.actorDiscordId.trim();
  const targetUserId = input.targetUserId.trim();
  const reason = input.reason.trim();
  requireOwner(actorDiscordId);
  if (!targetUserId) throw new Error("USER_NOT_FOUND");
  if (!reason || reason.length > 300) {
    throw new Error("BAD_REQUEST:Enter a reason up to 300 characters.");
  }
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");

  const result = await prisma.$transaction(async (tx) => {
    const [target, actor] = await Promise.all([
      tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, discordId: true, discordUsername: true },
      }),
      tx.user.findUnique({ where: { discordId: actorDiscordId }, select: { id: true } }),
    ]);
    if (!target) throw new Error("USER_NOT_FOUND");

    const existing = await tx.userTagAssignment.findUnique({
      where: { userId_tag: { userId: target.id, tag: "ROBINHOOD_ADMIN" } },
      select: { userId: true },
    });
    const shouldExist = input.action === "give-admin";
    const changeResult = shouldExist
      ? await tx.userTagAssignment.createMany({
          data: [{ userId: target.id, tag: "ROBINHOOD_ADMIN" }],
          skipDuplicates: true,
        })
      : await tx.userTagAssignment.deleteMany({
          where: { userId: target.id, tag: "ROBINHOOD_ADMIN" },
        });
    const changed = changeResult.count === 1;

    const auditInput: WriteAuditLogInput = {
      actorUserId: actor?.id,
      actorDiscordId,
      targetUserId: target.id,
      action:
        input.action === "give-admin"
          ? changed
            ? "DISCORD_BOT_STAFF_ACCESS_GRANTED"
            : "DISCORD_BOT_STAFF_ACCESS_GRANT_CONFIRMED"
          : changed
            ? "DISCORD_BOT_STAFF_ACCESS_REMOVED"
            : "DISCORD_BOT_STAFF_ACCESS_REMOVAL_CONFIRMED",
      entityType: "USER",
      entityId: target.id,
      description:
        input.action === "give-admin"
          ? changed
            ? "Granted Discord bot staff access"
            : "Confirmed Discord bot staff access"
          : changed
            ? "Removed Discord bot staff access"
            : "Confirmed Discord bot staff access is absent",
      metadata: {
        source: "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        reason,
        previousBotStaffAccess: Boolean(existing),
        newBotStaffAccess: shouldExist,
        changed,
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const metadata = await writeAuditLogInTransaction(tx, auditInput);
    return { target, changed, auditInput, metadata };
  });

  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
  return {
    action: input.action,
    changed: result.changed,
    targetDiscordId: result.target.discordId,
    targetDiscordUsername: result.target.discordUsername,
  };
}
