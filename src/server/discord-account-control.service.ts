import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { getRmaDiscordBotConfig } from "@/server/discord-bot-config";
import { isDatabaseConfigured, prisma } from "@/server/db";

export type RmaAccountControlResult = {
  action: "freeze" | "unfreeze";
  changed: boolean;
  targetDiscordId: string;
  targetDiscordUsername: string;
  pausedScheduledTrades: number;
  schedulePauseFailed: boolean;
  openOrdersAttempted: number;
  openOrdersCancelled: number;
  openOrderCancellationFailed: number;
  openOrderLookupFailed: boolean;
  auditFailures: number;
};

function requireOwner(actorDiscordId: string): void {
  if (!getRmaDiscordBotConfig().ownerUserIds.has(actorDiscordId)) {
    throw new Error("FORBIDDEN");
  }
}

function normalizedReason(value: string): string {
  const reason = value.trim();
  if (!reason || reason.length > 300) {
    throw new Error("BAD_REQUEST:Enter a reason up to 300 characters.");
  }
  return reason;
}

function accountStatusAction(action: "freeze" | "unfreeze", changed: boolean): string {
  if (action === "freeze") return changed ? "RMA_ACCOUNT_FROZEN" : "RMA_ACCOUNT_FREEZE_CONFIRMED";
  return changed ? "RMA_ACCOUNT_UNFROZEN" : "RMA_ACCOUNT_UNFREEZE_CONFIRMED";
}

async function writeOrderCancellationAudit(input: {
  actorDiscordId: string;
  targetUserId: string;
  orderId: string;
  reason: string;
  outcome: "SUCCEEDED" | "FAILED";
  detail?: string;
}): Promise<boolean> {
  try {
    const actor = await prisma.user.findUnique({
      where: { discordId: input.actorDiscordId },
      select: { id: true },
    });
    const { writeAuditLog } = await import("@/server/audit.service");
    await writeAuditLog({
      actorUserId: actor?.id,
      actorDiscordId: input.actorDiscordId,
      targetUserId: input.targetUserId,
      action:
        input.outcome === "SUCCEEDED"
          ? "TERMINAL_ORDER_CANCELLED_ON_FREEZE"
          : "TERMINAL_ORDER_CANCEL_FAILED_ON_FREEZE",
      entityType: "USER",
      entityId: input.orderId,
      description:
        input.outcome === "SUCCEEDED"
          ? "Cancelled open order during account freeze"
          : "Could not cancel open order during account freeze",
      metadata: {
        source: "DISCORD_BOT",
        severity: input.outcome === "SUCCEEDED" ? "action" : "warning",
        outcome: input.outcome,
        reason: input.reason,
        orderId: input.orderId,
        ...(input.detail ? { detail: input.detail.slice(0, 200) } : {}),
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function setRmaAccountFrozen(input: {
  action: "freeze" | "unfreeze";
  targetUserId: string;
  actorDiscordId: string;
  reason: string;
}): Promise<RmaAccountControlResult> {
  const actorDiscordId = input.actorDiscordId.trim();
  const targetUserId = input.targetUserId.trim();
  const reason = normalizedReason(input.reason);
  requireOwner(actorDiscordId);
  if (!targetUserId) throw new Error("USER_NOT_FOUND");
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");

  const result = await prisma.$transaction(async (tx) => {
    const [target, actor] = await Promise.all([
      tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, discordId: true, discordUsername: true, accountStatus: true },
      }),
      tx.user.findUnique({
        where: { discordId: actorDiscordId },
        select: { id: true },
      }),
    ]);
    if (!target) throw new Error("USER_NOT_FOUND");
    if (target.accountStatus === "RESTRICTED") {
      throw new Error("ACCOUNT_RESTRICTED");
    }

    const nextStatus = input.action === "freeze" ? "FROZEN" : "ACTIVE";
    const currentStatus = String(target.accountStatus).toUpperCase();
    const changed = currentStatus !== nextStatus;
    if (changed) {
      await tx.user.update({
        where: { id: targetUserId },
        data: { accountStatus: nextStatus },
      });
    }

    const auditInput: WriteAuditLogInput = {
      actorUserId: actor?.id,
      actorDiscordId,
      targetUserId,
      action: accountStatusAction(input.action, changed),
      entityType: "USER",
      entityId: targetUserId,
      description:
        input.action === "freeze"
          ? changed
            ? "Froze RMA account"
            : "Confirmed RMA account freeze"
          : changed
            ? "Unfroze RMA account"
            : "Confirmed RMA account is active",
      metadata: {
        source: "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        reason,
        previousStatus: currentStatus,
        newStatus: nextStatus,
        changed,
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const metadata = await writeAuditLogInTransaction(tx, auditInput);
    return { target, actorUserId: actor?.id, changed, auditInput, metadata };
  });

  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.metadata);

  let pausedScheduledTrades = 0;
  let schedulePauseFailed = false;
  if (input.action === "freeze") {
    try {
      const { pauseActiveSchedulesForAccountFreeze } = await import(
        "@/server/terminal-scheduled-trade.service"
      );
      pausedScheduledTrades = await pauseActiveSchedulesForAccountFreeze({
        targetUserId,
        actorDiscordId,
        reason,
      });
    } catch (error) {
      schedulePauseFailed = true;
      console.error("[discord account control] could not pause schedules after freeze", {
        targetUserId,
        error,
      });
    }
  }

  let openOrdersAttempted = 0;
  let openOrdersCancelled = 0;
  let openOrderCancellationFailed = 0;
  let openOrderLookupFailed = false;
  let auditFailures = 0;

  if (input.action === "freeze") {
    let openOrders: Array<{ id: string; portfolioId: string }>;
    try {
      openOrders = await prisma.terminalOrder.findMany({
        where: {
          createdByUserId: targetUserId,
          status: { in: ["OPEN", "PARTIAL"] },
          executionVenue: "TSE",
        },
        select: { id: true, portfolioId: true },
      });
    } catch (error) {
      console.error("[discord account control] could not list open orders for freeze", {
        targetUserId,
        error,
      });
      openOrderLookupFailed = true;
      openOrders = [];
    }

    if (openOrders.length > 0) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const client = getTseClient({ userId: targetUserId });
      const { cancelTerminalStockOrder } = await import("@/server/terminal-stock-order.service");
      for (const order of openOrders) {
        openOrdersAttempted += 1;
        let outcome: "SUCCEEDED" | "FAILED" = "FAILED";
        let detail = "Cancellation was not confirmed.";
        try {
          const result = await cancelTerminalStockOrder({
            userId: targetUserId,
            portfolioId: order.portfolioId,
            orderId: order.id,
            client,
          });
          if (result.ok) {
            outcome = "SUCCEEDED";
            openOrdersCancelled += 1;
            detail = "cancelled";
          } else {
            openOrderCancellationFailed += 1;
            detail = result.errors.join("; ") || detail;
          }
        } catch (error) {
          openOrderCancellationFailed += 1;
          detail = error instanceof Error ? error.message : "Cancellation failed.";
        }
        if (
          !(await writeOrderCancellationAudit({
            actorDiscordId,
            targetUserId,
            orderId: order.id,
            reason,
            outcome,
            detail,
          }))
        ) {
          auditFailures += 1;
        }
      }
    }
  }

  return {
    action: input.action,
    changed: result.changed,
    targetDiscordId: result.target.discordId,
    targetDiscordUsername: result.target.discordUsername,
    pausedScheduledTrades,
    schedulePauseFailed,
    openOrdersAttempted,
    openOrdersCancelled,
    openOrderCancellationFailed,
    openOrderLookupFailed,
    auditFailures,
  };
}
