import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { getRmaDiscordBotPermission } from "@/server/discord-bot-config";
import { isDatabaseConfigured, prisma } from "@/server/db";

async function requireStaff(actorDiscordId: string, guildId: string | undefined): Promise<void> {
  if (!(await getRmaDiscordBotPermission(actorDiscordId, guildId))) throw new Error("FORBIDDEN");
}

function requireDatabase(): void {
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");
}

function cents(value: { mul(value: number): { toFixed(digits: number): string } }): number {
  return Number(value.mul(100).toFixed(0));
}

export async function getPendingWithdrawalsForDiscord(input: {
  actorDiscordId: string;
  guildId: string | undefined;
  limit?: number;
}): Promise<Array<{
  id: string;
  userId: string;
  discordId: string;
  discordUsername: string;
  minecraftUsername: string;
  portfolioId: string;
  portfolioName: string;
  amountCents: number;
  createdAt: string;
}>> {
  await requireStaff(input.actorDiscordId.trim(), input.guildId);
  requireDatabase();
  const limit = Math.min(Math.max(input.limit ?? 15, 1), 25);
  const requests = await prisma.terminalWithdrawalRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: {
      id: true,
      userId: true,
      minecraftUsername: true,
      amount: true,
      createdAt: true,
      portfolioId: true,
      user: { select: { discordId: true, discordUsername: true } },
      portfolio: { select: { name: true } },
    },
  });
  return requests.map((request) => ({
    id: request.id,
    userId: request.userId,
    discordId: request.user.discordId,
    discordUsername: request.user.discordUsername,
    minecraftUsername: request.minecraftUsername,
    portfolioId: request.portfolioId,
    portfolioName: request.portfolio.name,
    amountCents: cents(request.amount),
    createdAt: request.createdAt.toISOString(),
  }));
}

export async function getWithdrawalChoicesForDiscord(input: {
  actorDiscordId: string;
  guildId: string | undefined;
  search: string;
}): Promise<Array<{ id: string; label: string }>> {
  await requireStaff(input.actorDiscordId.trim(), input.guildId);
  requireDatabase();
  const search = input.search.trim();
  if (!search) return [];
  const requests = await prisma.terminalWithdrawalRequest.findMany({
    where: {
      status: "PENDING",
      OR: [
        { id: { startsWith: search } },
        { user: { discordUsername: { contains: search, mode: "insensitive" } } },
        { user: { discordId: { startsWith: search } } },
        { minecraftUsername: { contains: search, mode: "insensitive" } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 25,
    select: {
      id: true,
      amount: true,
      minecraftUsername: true,
      user: { select: { discordUsername: true } },
    },
  });
  return requests.map((request) => ({
    id: request.id,
    label: `${request.id} · ${request.user.discordUsername} · $${(cents(request.amount) / 100).toFixed(2)}`.slice(0, 100),
  }));
}

export async function resolveWithdrawalFromDiscord(input: {
  action: "paid" | "reject";
  actorDiscordId: string;
  guildId: string | undefined;
  interactionId: string;
  requestId: string;
  reason: string;
  payoutSent?: boolean;
}): Promise<{
  action: "paid" | "reject";
  requestId: string;
  targetUserId: string;
  discordId: string;
  discordUsername: string;
  portfolioId: string;
  portfolioName: string;
  amountCents: number;
  availableCashCents: number;
  reservedCashCents: number;
  completedAt: string;
}> {
  const actorDiscordId = input.actorDiscordId.trim();
  const requestId = input.requestId.trim();
  const reason = input.reason.trim();
  await requireStaff(actorDiscordId, input.guildId);
  requireDatabase();
  if (!/^\d{16,22}$/.test(input.interactionId)) throw new Error("INVALID_INTERACTION");
  if (!requestId) throw new Error("WITHDRAWAL_NOT_FOUND");
  if (!reason || reason.length > 300) throw new Error("BAD_REQUEST:Enter a reason up to 300 characters.");
  if (input.action === "paid" && input.payoutSent !== true) {
    throw new Error("PAYOUT_CONFIRMATION_REQUIRED");
  }

  const result = await prisma.$transaction(async (tx) => {
    const [request, actor] = await Promise.all([
      tx.terminalWithdrawalRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          userId: true,
          portfolioId: true,
          amount: true,
          status: true,
          user: { select: { discordId: true, discordUsername: true } },
          portfolio: { select: { name: true } },
        },
      }),
      tx.user.findUnique({ where: { discordId: actorDiscordId }, select: { id: true } }),
    ]);
    if (!request) throw new Error("WITHDRAWAL_NOT_FOUND");

    const nextStatus = input.action === "paid" ? "PAID" : "REJECTED";
    const completedAt = new Date();
    const claimed = await tx.terminalWithdrawalRequest.updateMany({
      where: { id: request.id, status: "PENDING" },
      data: { status: nextStatus, completedAt },
    });
    if (claimed.count !== 1) throw new Error("WITHDRAWAL_ALREADY_HANDLED");

    const cashAccountBefore = await tx.terminalPortfolioCashAccount.findUnique({
      where: { portfolioId: request.portfolioId },
      select: { id: true },
    });
    if (!cashAccountBefore) throw new Error("WITHDRAWAL_RESERVE_INCONSISTENT");

    const amount = request.amount;
    const cashChanged = await tx.terminalPortfolioCashAccount.updateMany({
      where: { portfolioId: request.portfolioId, reservedCash: { gte: amount } },
      data: {
        reservedCash: { decrement: amount },
        ...(input.action === "reject" ? { availableCash: { increment: amount } } : {}),
        version: { increment: 1 },
      },
    });
    if (cashChanged.count !== 1) throw new Error("WITHDRAWAL_RESERVE_INCONSISTENT");

    const cashAccount = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({
      where: { id: cashAccountBefore.id },
    });
    const pendingEntry = await tx.terminalCashLedgerEntry.updateMany({
      where: {
        portfolioId: request.portfolioId,
        externalReference: `withdrawal:${request.id}`,
        kind: "CASH_WITHDRAWAL",
        status: "PENDING",
      },
      data: { status: "VOIDED" },
    });
    if (pendingEntry.count !== 1) throw new Error("WITHDRAWAL_LEDGER_INCONSISTENT");

    const ledgerActionId = `withdrawal-resolution:${request.id}:${input.action}`;
    const ledgerAmount = input.action === "paid" ? amount.neg() : amount;
    const description = input.action === "paid"
      ? "Manual withdrawal paid"
      : "Withdrawal rejected; reserved cash released";
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: request.portfolioId,
        cashAccountId: cashAccount.id,
        amount: ledgerAmount,
        availableCashAfter: cashAccount.availableCash,
        reservedCashAfter: cashAccount.reservedCash,
        kind: input.action === "paid" ? "CASH_WITHDRAWAL" : "RELEASE_RESERVE",
        status: "POSTED",
        description,
        externalReference: ledgerActionId,
        idempotencyKey: ledgerActionId,
        actorUserId: actor?.id ?? null,
        source: input.action === "paid" ? "discord_withdrawal_paid" : "discord_withdrawal_rejected",
      },
    });
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId: request.portfolioId,
        kind: input.action === "paid" ? "CASH_WITHDRAWAL" : "ADJUSTMENT",
        occurredAt: completedAt,
        amount: ledgerAmount,
        description,
        cashAfter: cashAccount.availableCash.add(cashAccount.reservedCash),
      },
    });

    const amountCents = cents(amount);
    const auditInput: WriteAuditLogInput = {
      actorUserId: actor?.id,
      actorDiscordId,
      targetUserId: request.userId,
      action: input.action === "paid" ? "TERMINAL_WITHDRAWAL_PAID" : "TERMINAL_WITHDRAWAL_REJECTED",
      entityType: "USER",
      entityId: request.id,
      description: input.action === "paid"
        ? `Marked a ${(amountCents / 100).toFixed(2)} withdrawal from ${request.portfolio.name} as paid`
        : `Rejected a ${(amountCents / 100).toFixed(2)} withdrawal from ${request.portfolio.name} and released reserved cash`,
      metadata: {
        source: "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        interactionId: input.interactionId,
        requestId: request.id,
        portfolioId: request.portfolioId,
        portfolioName: request.portfolio.name,
        amount: (amountCents / 100).toFixed(2),
        amountCents,
        currency: "FLORIN",
        reason,
        payoutSent: input.action === "paid",
        previousStatus: request.status,
        newStatus: nextStatus,
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const metadata = await writeAuditLogInTransaction(tx, auditInput);
    return {
      action: input.action,
      requestId: request.id,
      targetUserId: request.userId,
      discordId: request.user.discordId,
      discordUsername: request.user.discordUsername,
      portfolioId: request.portfolioId,
      portfolioName: request.portfolio.name,
      amountCents,
      availableCashCents: cents(cashAccount.availableCash),
      reservedCashCents: cents(cashAccount.reservedCash),
      completedAt: completedAt.toISOString(),
      auditInput,
      metadata,
    };
  });

  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
  return {
    action: result.action,
    requestId: result.requestId,
    targetUserId: result.targetUserId,
    discordId: result.discordId,
    discordUsername: result.discordUsername,
    portfolioId: result.portfolioId,
    portfolioName: result.portfolioName,
    amountCents: result.amountCents,
    availableCashCents: result.availableCashCents,
    reservedCashCents: result.reservedCashCents,
    completedAt: result.completedAt,
  };
}
