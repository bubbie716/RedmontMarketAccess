import type { Prisma } from "@prisma/client";
import type { RobinhoodUser, DiscordProfile } from "@/lib/auth/types";
import { fromDbAccountStatus } from "@/server/enum-map";
import { prisma } from "@/server/db";

type RobinhoodUserRecord = Prisma.UserGetPayload<Prisma.UserDefaultArgs>;

function toRobinhoodUser(user: RobinhoodUserRecord): RobinhoodUser {
  const avatarUrl = user.discordAvatar
    ? `https://cdn.discordapp.com/avatars/${user.discordId}/${user.discordAvatar}.png?size=128`
    : null;

  return {
    id: user.id,
    discordId: user.discordId,
    discordUsername: user.discordUsername,
    avatarUrl,
    email: user.email,
    minecraftUsername: user.minecraftUsername,
    minecraftVerifiedAt: user.minecraftVerifiedAt?.toISOString() ?? null,
    // Website sessions are customer-only; ROBINHOOD_ADMIN is used by the Discord bot.
    tags: [],
    accountStatus: fromDbAccountStatus(user.accountStatus),
    internalAccess: false,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt.toISOString(),
  };
}

function displayName(profile: DiscordProfile): string {
  return profile.global_name?.trim() || profile.username;
}

/** Independent Discord identity provisioning; no company or Bank side effects. */
export async function upsertRobinhoodUserFromDiscord(
  profile: DiscordProfile,
): Promise<{ user: RobinhoodUser; created: boolean }> {
  const now = new Date();
  const createData = {
    discordId: profile.id,
    discordUsername: displayName(profile),
    discordAvatar: profile.avatar,
    email: profile.email ?? null,
    lastLoginAt: now,
  };
  const updateData = {
    discordUsername: displayName(profile),
    discordAvatar: profile.avatar,
    email: profile.email ?? undefined,
    lastLoginAt: now,
  };

  let user: RobinhoodUserRecord;
  let created = false;
  const existingUser = await prisma.user.findUnique({
    where: { discordId: profile.id },
  });

  if (existingUser) {
    user = await prisma.user.update({
      where: { id: existingUser.id },
      data: updateData,
    });
  } else {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({ data: createData });
        await tx.terminalPortfolio.create({
          data: {
            name: `${createdUser.discordUsername}'s Portfolio`,
            ownerType: "PERSONAL",
            ownerUserId: createdUser.id,
            createdByUserId: createdUser.id,
            isDefault: true,
            status: "ACTIVE",
            cashAccount: { create: { availableCash: 0, reservedCash: 0 } },
          },
        });
        const auditInput = {
          actorUserId: createdUser.id,
          actorDiscordId: createdUser.discordId,
          targetUserId: createdUser.id,
          action: "USER_SIGNED_UP",
          entityType: "USER" as const,
          entityId: createdUser.id,
          description: "Signed up for Redmont Market Access",
          metadata: {
            source: "WEBSITE",
            severity: "action",
            outcome: "SUCCEEDED",
          },
        };
        const { writeAuditLogInTransaction } = await import("@/server/audit.service");
        const metadata = await writeAuditLogInTransaction(tx, auditInput);
        return { user: createdUser, auditInput, metadata };
      });
      user = result.user;
      created = true;
      const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
      await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
    } catch (error) {
      const isUniqueConflict =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002";
      if (!isUniqueConflict) throw error;
      user = await prisma.user.update({
        where: { discordId: profile.id },
        data: updateData,
      });
    }
  }

  return { user: toRobinhoodUser(user), created };
}

export async function loadRobinhoodUserById(userId: string): Promise<RobinhoodUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });
  return user ? toRobinhoodUser(user) : null;
}

export async function loadRobinhoodUserOrThrow(userId: string): Promise<RobinhoodUser> {
  const user = await loadRobinhoodUserById(userId);
  if (!user) throw new Error("FORBIDDEN");
  return user;
}
