import type { Prisma } from "@prisma/client";
import { isDatabaseConfigured, prisma } from "@/server/db";
import { getMaintenanceScopeFlagsOrThrow } from "@/server/robinhood-platform-settings.service";
import { isMaintenanceStaffDiscordId } from "@/server/maintenance-staff.service";

export type RmaMutationKind = "trade" | "transfer" | "withdrawal";

export type RmaMutationGuardCode =
  | "ACCOUNT_NOT_FOUND"
  | "ACCOUNT_RESTRICTED"
  | "MAINTENANCE_MODE"
  | "OPERATION_GUARD_UNAVAILABLE";

export class RmaMutationGuardError extends Error {
  constructor(
    readonly code: RmaMutationGuardCode,
    message: string,
  ) {
    super(message);
    this.name = "RmaMutationGuardError";
  }
}

type MutationGuardClient = Pick<Prisma.TransactionClient, "user" | "platformSetting">;

const MAINTENANCE_MESSAGES: Record<RmaMutationKind, string> = {
  trade: "New trades are paused during Redmont Market Access maintenance.",
  transfer: "Cash transfers are paused during Redmont Market Access maintenance.",
  withdrawal: "Withdrawal requests are paused during Redmont Market Access maintenance.",
};

/**
 * Re-check account status and maintenance at the service boundary so a stale
 * session or background job cannot bypass an operator's latest control change.
 * Deposit ingestion intentionally does not use this guard.
 */
export async function assertRmaUserMutationAllowed(
  userId: string,
  mutation: RmaMutationKind,
  client: MutationGuardClient = prisma,
): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new RmaMutationGuardError(
      "OPERATION_GUARD_UNAVAILABLE",
      "Account and maintenance controls are temporarily unavailable.",
    );
  }

  let user: { accountStatus: string; discordId: string } | null;
  try {
    user = await client.user.findUnique({
      where: { id: userId },
      select: { accountStatus: true, discordId: true },
    });
  } catch {
    throw new RmaMutationGuardError(
      "OPERATION_GUARD_UNAVAILABLE",
      "Account and maintenance controls are temporarily unavailable.",
    );
  }

  if (!user) {
    throw new RmaMutationGuardError("ACCOUNT_NOT_FOUND", "This RMA account is unavailable.");
  }
  if (String(user.accountStatus).toUpperCase() !== "ACTIVE") {
    throw new RmaMutationGuardError(
      "ACCOUNT_RESTRICTED",
      "This RMA account is frozen or restricted.",
    );
  }

  let scopes;
  try {
    scopes = await getMaintenanceScopeFlagsOrThrow(client);
  } catch {
    throw new RmaMutationGuardError(
      "OPERATION_GUARD_UNAVAILABLE",
      "Account and maintenance controls are temporarily unavailable.",
    );
  }

  if ((scopes.sitewide || scopes.terminal) && !isMaintenanceStaffDiscordId(user.discordId)) {
    throw new RmaMutationGuardError("MAINTENANCE_MODE", MAINTENANCE_MESSAGES[mutation]);
  }
}
