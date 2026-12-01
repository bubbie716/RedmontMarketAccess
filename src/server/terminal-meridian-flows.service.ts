import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { prisma, isDatabaseConfigured } from "@/server/db";
import { getRmaDiscordBotPermission } from "@/server/discord-bot-config";
import { isPaperTradingEnabled } from "@/server/paper-trading-mode.service";
import {
  decryptMeridianAccountNumber,
  fetchMeridianTransactions,
  isMeridianBusinessApiConfigured,
  isMeridianPersonalApiConfigured,
  lookupMeridianAccount,
  lookupMeridianPlayer,
  meridianBankAccountId,
  meridianIdempotencyKey,
  MeridianApiError,
  transferMeridianToAccount,
  withdrawMeridianToPlayer,
  type MeridianApiScope,
  type MeridianTransaction,
} from "@/server/meridian-api";
import {
  formatDollarCents,
} from "@/server/terminal-cash-management.service";
import {
  fetchTreasuryFirmIdentity,
  transferBusinessFundsToFirm,
  transferBusinessFundsToPlayer,
  transferPersonalFundsToFirm,
  isTreasuryDepositRoutingConfigured,
  TreasuryRoutingApiError,
} from "@/server/treasury-deposit-routing-api";
import { resolveRmaTreasuryAccountId } from "@/server/democracycraft-treasury-api";
import { fetchTseCustodyCashBalance, isTseCustodyApiConfigured } from "@/server/tse-custody-api";

type WithdrawalAction = "reject" | "send" | "send-meridian";
const WITHDRAWAL_SETTLEMENT_WINDOW_MS = 15 * 60_000;

function requireDatabase(): void {
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");
}

function amountCents(amount: Prisma.Decimal): number {
  return Number(amount.mul(100).toFixed(0));
}

function centsDecimal(cents: number): Prisma.Decimal {
  return new Prisma.Decimal(formatDollarCents(cents));
}

function normalizedName(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function isSettledTransaction(transaction: MeridianTransaction): boolean {
  const status = transaction.status?.trim().toLowerCase();
  return !status || !["pending", "processing", "failed", "rejected", "cancelled", "canceled"].includes(status);
}

async function getActorUserId(discordId: string): Promise<string | undefined> {
  const actor = await prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  return actor?.id;
}

async function claimWithdrawalStage(input: {
  requestId: string;
  stage: "TREASURY_PLAYER_IN_FLIGHT" | "MERIDIAN_PLAYER_IN_FLIGHT" | "MERIDIAN_BANK_IN_FLIGHT" | "TREASURY_CUSTODIAN_IN_FLIGHT" | "PERSONAL_TREASURY_FIRM_IN_FLIGHT";
  route: "TREASURY" | "MERIDIAN";
  actorDiscordId: string;
  guildId: string;
  channelId: string;
  messageId: string;
  interactionId: string;
  reason: string;
  canResume: boolean;
}): Promise<boolean> {
  const request = await prisma.terminalWithdrawalRequest.findUnique({
    where: { id: input.requestId },
    select: { status: true, payoutStage: true, payoutRoute: true },
  });
  if (!request || request.status !== "PENDING") throw new Error("WITHDRAWAL_NOT_FOUND");
  if (
    request.payoutStage === input.stage &&
    request.payoutRoute === input.route &&
    input.canResume
  ) return true;
  if (request.payoutStage !== "READY") throw new Error("WITHDRAWAL_ALREADY_PROCESSING");

  const now = new Date();
  const changed = await prisma.terminalWithdrawalRequest.updateMany({
    where: { id: input.requestId, status: "PENDING", payoutStage: "READY" },
    data: {
      payoutStage: input.stage,
      payoutRoute: input.route,
      payoutInitiatedByDiscordId: input.actorDiscordId,
      payoutGuildId: input.guildId,
      payoutChannelId: input.channelId,
      payoutMessageId: input.messageId,
      payoutInteractionId: input.interactionId,
      payoutReason: input.reason,
      payoutFailureCode: null,
      payoutInitiatedAt: now,
    },
  });
  if (changed.count === 1) return true;
  const current = await prisma.terminalWithdrawalRequest.findUnique({
    where: { id: input.requestId },
    select: { status: true, payoutStage: true, payoutRoute: true },
  });
  if (current?.status === "PENDING" && current.payoutStage === input.stage && current.payoutRoute === input.route && input.canResume) {
    return true;
  }
  throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
}

async function setWithdrawalStage(
  requestId: string,
  from: string,
  to: string,
  data: Record<string, unknown> = {},
): Promise<void> {
  const changed = await prisma.terminalWithdrawalRequest.updateMany({
    where: { id: requestId, status: "PENDING", payoutStage: from as never },
    data: { payoutStage: to as never, ...data } as never,
  });
  if (changed.count !== 1) throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
}

async function markWithdrawalReconciliation(requestId: string, failureCode: string): Promise<void> {
  await prisma.terminalWithdrawalRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: { payoutStage: "RECONCILIATION", payoutFailureCode: failureCode.slice(0, 120) },
  });
}

async function completeWithdrawalPayout(requestId: string, payoutMethod: string): Promise<{
  requestId: string;
  targetUserId: string;
  discordId: string;
  discordUsername: string;
  amountCents: number;
  portfolioName: string;
  payoutChannelId: string | null;
  payoutMessageId: string | null;
}> {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.terminalWithdrawalRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        userId: true,
        portfolioId: true,
        amount: true,
        status: true,
        payoutFirmName: true,
        payoutStage: true,
        payoutInitiatedByDiscordId: true,
        payoutChannelId: true,
        payoutMessageId: true,
        payoutReason: true,
        payoutInteractionId: true,
        user: { select: { discordId: true, discordUsername: true } },
        portfolio: { select: { name: true } },
      },
    });
    if (!request) throw new Error("WITHDRAWAL_NOT_FOUND");
    if (request.status !== "PENDING") throw new Error("WITHDRAWAL_ALREADY_HANDLED");
    const completedAt = new Date();
    const claimed = await tx.terminalWithdrawalRequest.updateMany({
      where: { id: request.id, status: "PENDING", payoutStage: request.payoutStage },
      data: { status: "PAID", payoutStage: "COMPLETED", payoutFailureCode: null, completedAt },
    });
    if (claimed.count !== 1) throw new Error("WITHDRAWAL_ALREADY_HANDLED");

    const before = await tx.terminalPortfolioCashAccount.findUnique({
      where: { portfolioId: request.portfolioId },
      select: { id: true },
    });
    if (!before) throw new Error("WITHDRAWAL_RESERVE_INCONSISTENT");
    const changed = await tx.terminalPortfolioCashAccount.updateMany({
      where: { portfolioId: request.portfolioId, reservedCash: { gte: request.amount } },
      data: { reservedCash: { decrement: request.amount }, version: { increment: 1 } },
    });
    if (changed.count !== 1) throw new Error("WITHDRAWAL_RESERVE_INCONSISTENT");
    const cash = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: before.id } });
    const pending = await tx.terminalCashLedgerEntry.updateMany({
      where: {
        portfolioId: request.portfolioId,
        externalReference: `withdrawal:${request.id}`,
        kind: "CASH_WITHDRAWAL",
        status: "PENDING",
      },
      data: { status: "VOIDED" },
    });
    if (pending.count !== 1) throw new Error("WITHDRAWAL_LEDGER_INCONSISTENT");

    const cents = amountCents(request.amount);
    const ledgerKey = `withdrawal-resolution:${request.id}:paid`;
    const payoutLabel = payoutMethod === "treasury_firm" ? "in-game firm" : payoutMethod;
    const description = `Withdrawal paid via ${payoutLabel}`;
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: request.portfolioId,
        cashAccountId: cash.id,
        amount: request.amount.neg(),
        availableCashAfter: cash.availableCash,
        reservedCashAfter: cash.reservedCash,
        kind: "CASH_WITHDRAWAL",
        status: "POSTED",
        description,
        externalReference: ledgerKey,
        idempotencyKey: ledgerKey,
        actorUserId: null,
        source: `discord_withdrawal_${payoutMethod.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      },
    });
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId: request.portfolioId,
        kind: "CASH_WITHDRAWAL",
        occurredAt: completedAt,
        amount: request.amount.neg(),
        description,
        cashAfter: cash.availableCash.add(cash.reservedCash),
      },
    });

    const actorUserId = request.payoutInitiatedByDiscordId
      ? (await tx.user.findUnique({
          where: { discordId: request.payoutInitiatedByDiscordId },
          select: { id: true },
        }))?.id
      : undefined;
    const auditInput: WriteAuditLogInput = {
      actorUserId,
      actorDiscordId: request.payoutInitiatedByDiscordId ?? undefined,
      targetUserId: request.userId,
      action: "TERMINAL_WITHDRAWAL_PAID",
      entityType: "USER",
      entityId: request.id,
      description: request.payoutFirmName
        ? `Paid a ${formatDollarCents(cents)} withdrawal from ${request.portfolio.name} to ${request.payoutFirmName} via Treasury`
        : `Paid a ${formatDollarCents(cents)} withdrawal from ${request.portfolio.name} via ${payoutMethod}`,
      metadata: {
        source: payoutMethod === "meridian" ? "MERIDIAN" : "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        interactionId: request.payoutInteractionId,
        requestId: request.id,
        portfolioId: request.portfolioId,
        portfolioName: request.portfolio.name,
        amount: formatDollarCents(cents),
        amountCents: cents,
        currency: "FLORIN",
        reason: request.payoutReason,
        payoutMethod,
        ...(request.payoutFirmName
          ? { payoutRecipientType: "IN_GAME_FIRM", payoutRecipientName: request.payoutFirmName }
          : {}),
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const metadata = await writeAuditLogInTransaction(tx, auditInput);
    return {
      requestId: request.id,
      targetUserId: request.userId,
      discordId: request.user.discordId,
      discordUsername: request.user.discordUsername,
      amountCents: cents,
      portfolioName: request.portfolio.name,
      payoutChannelId: request.payoutChannelId,
      payoutMessageId: request.payoutMessageId,
      auditInput,
      metadata,
    };
  });
  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
  if (result.payoutChannelId && result.payoutMessageId) {
    const { markWithdrawalQueueMessageResolved } = await import("@/server/discord-withdrawal-queue.service");
    await markWithdrawalQueueMessageResolved({
      channelId: result.payoutChannelId,
      messageId: result.payoutMessageId,
      requestId: result.requestId,
      action: payoutMethod.includes("meridian") ? "sent-meridian" : "paid",
      discordUsername: result.discordUsername,
      amount: formatDollarCents(result.amountCents),
    });
  }
  return {
    requestId: result.requestId,
    targetUserId: result.targetUserId,
    discordId: result.discordId,
    discordUsername: result.discordUsername,
    amountCents: result.amountCents,
    portfolioName: result.portfolioName,
    payoutChannelId: result.payoutChannelId,
    payoutMessageId: result.payoutMessageId,
  };
}

function withdrawalIdempotency(requestId: string, stage: string): string {
  return meridianIdempotencyKey(`rma-withdrawal:${requestId}:${stage}`);
}

async function revalidateMeridianRecipient(request: {
  meridianAccountNumberEncrypted: string | null;
  meridianRecipientName: string | null;
}): Promise<string> {
  if (!request.meridianAccountNumberEncrypted || !request.meridianRecipientName) {
    throw new Error("MERIDIAN_RECIPIENT_NOT_LINKED");
  }
  const accountNumber = await decryptMeridianAccountNumber(request.meridianAccountNumberEncrypted);
  const currentRecipient = await lookupMeridianAccount(accountNumber, "business");
  if (normalizedName(currentRecipient.recipientName) !== normalizedName(request.meridianRecipientName)) {
    throw new Error("MERIDIAN_RECIPIENT_CHANGED");
  }
  return accountNumber;
}

async function revalidateMeridianPlayer(request: {
  minecraftUsername: string;
  userId: string;
}): Promise<void> {
  const [recipient, user] = await Promise.all([
    lookupMeridianPlayer(request.minecraftUsername, "business"),
    prisma.user.findUnique({ where: { id: request.userId }, select: { minecraftUuid: true, minecraftVerifiedAt: true } }),
  ]);
  if (!user?.minecraftVerifiedAt || !user.minecraftUuid || recipient.recipientUuid !== user.minecraftUuid.toLowerCase()) {
    throw new Error("MERIDIAN_PLAYER_RECIPIENT_CHANGED");
  }
}

function treasuryFailure(error: unknown): "unknown" | "rejected" {
  return error instanceof TreasuryRoutingApiError && error.kind === "rejected"
    ? "rejected"
    : "unknown";
}

async function failWithdrawalStage(
  requestId: string,
  stage: string,
  error: unknown,
  externalSideEffectAlreadyOccurred = false,
): Promise<void> {
  const failureCode = error instanceof MeridianApiError
    ? `meridian_${error.status ?? error.kind}`
    : error instanceof TreasuryRoutingApiError
      ? `treasury_${error.status ?? error.kind}`
      : error instanceof Error
        ? error.message
        : "unknown_payout_error";
  if (
    externalSideEffectAlreadyOccurred ||
    (error instanceof MeridianApiError && error.kind === "unknown") ||
    (error instanceof TreasuryRoutingApiError && error.kind === "unknown") ||
    stage.includes("MERIDIAN_TRANSFER_IN_FLIGHT")
  ) {
    await markWithdrawalReconciliation(requestId, failureCode);
    return;
  }
  if (
    (error instanceof MeridianApiError && error.kind === "rejected") ||
    (error instanceof TreasuryRoutingApiError && treasuryFailure(error) === "rejected")
  ) {
    await prisma.terminalWithdrawalRequest.updateMany({
      where: { id: requestId, status: "PENDING", payoutStage: stage as never },
      data: {
        payoutStage: "READY",
        payoutRoute: null,
        payoutFailureCode: failureCode.slice(0, 120),
      },
    });
    return;
  }
  await prisma.terminalWithdrawalRequest.updateMany({
    where: { id: requestId, status: "PENDING", payoutStage: stage as never },
    data: { payoutFailureCode: failureCode.slice(0, 120) },
  });
}

async function processRegularBankWithdrawal(requestId: string): Promise<{
  status: "pending" | "paid";
  payout?: Awaited<ReturnType<typeof completeWithdrawalPayout>>;
}> {
  let request = await prisma.terminalWithdrawalRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      amount: true,
      minecraftUsername: true,
      status: true,
      payoutStage: true,
      payoutRoute: true,
      meridianAccountNumberEncrypted: true,
      meridianAccountNumberLast4: true,
    },
  });
  if (!request || request.status !== "PENDING") throw new Error("WITHDRAWAL_NOT_FOUND");

  if (request.payoutStage === "READY") {
    await prisma.terminalWithdrawalRequest.updateMany({
      where: { id: requestId, status: "PENDING", payoutStage: "READY" },
      data: { payoutStage: "TREASURY_CUSTODIAN_IN_FLIGHT", payoutRoute: "TREASURY", payoutFailureCode: null },
    });
    request = await prisma.terminalWithdrawalRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: {
        id: true,
        amount: true,
        minecraftUsername: true,
        status: true,
        payoutStage: true,
        payoutRoute: true,
        meridianAccountNumberEncrypted: true,
        meridianAccountNumberLast4: true,
      },
    });
  }

  if (request.payoutRoute !== "TREASURY") throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
  const amount = formatDollarCents(amountCents(request.amount));
  const custodian = process.env.ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME?.trim() || "prv8";
  if (request.payoutStage === "TREASURY_CUSTODIAN_IN_FLIGHT") {
    try {
      const accountId = await resolveRmaTreasuryAccountId();
      const result = await transferBusinessFundsToPlayer({
        fromAccountId: accountId,
        toPlayerName: custodian,
        amount,
        idempotencyKey: withdrawalIdempotency(request.id, "business-custodian"),
      });
      await setWithdrawalStage(request.id, "TREASURY_CUSTODIAN_IN_FLIGHT", "PERSONAL_TREASURY_FIRM_IN_FLIGHT", {
        rmaTreasuryTransactionId: BigInt(result.transactionId),
      });
    } catch (error) {
      await failWithdrawalStage(request.id, "TREASURY_CUSTODIAN_IN_FLIGHT", error);
      throw error;
    }
  }

  request = await prisma.terminalWithdrawalRequest.findUniqueOrThrow({
    where: { id: requestId },
    select: {
      id: true,
      amount: true,
      minecraftUsername: true,
      status: true,
      payoutStage: true,
      payoutRoute: true,
      meridianAccountNumberEncrypted: true,
      meridianAccountNumberLast4: true,
    },
  });
  if (request.payoutStage === "PERSONAL_TREASURY_FIRM_IN_FLIGHT") {
    const bankFirm = process.env.ROBINHOOD_MERIDIAN_BANK_FIRM_NAME?.trim() || "MeridianBank";
    try {
      const result = await transferPersonalFundsToFirm({
        toFirm: bankFirm,
        amount,
        idempotencyKey: withdrawalIdempotency(request.id, "personal-meridian-firm"),
      });
      await setWithdrawalStage(request.id, "PERSONAL_TREASURY_FIRM_IN_FLIGHT", "WAITING_PERSONAL_MERIDIAN_TRANSACTION", {
        personalTreasuryTransactionId: BigInt(result.transactionId),
        payoutInitiatedAt: new Date(),
      });
    } catch (error) {
      await failWithdrawalStage(request.id, "PERSONAL_TREASURY_FIRM_IN_FLIGHT", error, true);
      throw error;
    }
  }

  const latestRequest = await prisma.terminalWithdrawalRequest.findUniqueOrThrow({
    where: { id: requestId },
    select: { status: true, payoutStage: true },
  });
  if (latestRequest.payoutStage === "WAITING_PERSONAL_MERIDIAN_TRANSACTION") return { status: "pending" };
  if (latestRequest.payoutStage === "RECONCILIATION") throw new Error("WITHDRAWAL_REQUIRES_REVIEW");
  throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
}

export async function processWithdrawalPayoutFromDiscord(input: {
  action: WithdrawalAction;
  actorDiscordId: string;
  guildId: string;
  channelId: string;
  messageId: string;
  interactionId: string;
  requestId: string;
  reason: string;
}): Promise<{
  action: WithdrawalAction;
  requestId: string;
  targetUserId: string;
  discordId: string;
  discordUsername: string;
  amountCents: number;
  portfolioName: string;
  destination: "PLAYER" | "MERIDIAN";
  payoutMethod?: string;
  pending?: boolean;
}> {
  const actorDiscordId = input.actorDiscordId.trim();
  const requestId = input.requestId.trim();
  const reason = input.reason.trim();
  if (!(await getRmaDiscordBotPermission(actorDiscordId, input.guildId))) throw new Error("FORBIDDEN");
  requireDatabase();
  if (!/^\d{16,22}$/.test(input.interactionId)) throw new Error("INVALID_INTERACTION");
  if (!/^\d{16,22}$/.test(input.channelId) || !/^\d{16,22}$/.test(input.messageId)) throw new Error("INVALID_INTERACTION");
  if (!requestId) throw new Error("WITHDRAWAL_NOT_FOUND");
  if (!reason || reason.length > 300) throw new Error("BAD_REQUEST:Enter a reason up to 300 characters.");

  if (input.action === "reject") {
    const existing = await prisma.terminalWithdrawalRequest.findUnique({
      where: { id: requestId },
      select: { status: true, payoutStage: true, destination: true },
    });
    if (!existing || existing.status !== "PENDING") throw new Error("WITHDRAWAL_NOT_FOUND");
    if (existing.payoutStage !== "READY") throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
    const { resolveWithdrawalFromDiscord } = await import("@/server/terminal-withdrawal-operations.service");
    const rejected = await resolveWithdrawalFromDiscord({
      action: "reject",
      actorDiscordId,
      guildId: input.guildId,
      interactionId: input.interactionId,
      requestId,
      reason,
    });
    const { markWithdrawalQueueMessageResolved } = await import("@/server/discord-withdrawal-queue.service");
    await markWithdrawalQueueMessageResolved({
      channelId: input.channelId,
      messageId: input.messageId,
      requestId: rejected.requestId,
      action: "reject",
      discordUsername: rejected.discordUsername,
      amount: formatDollarCents(rejected.amountCents),
    });
    const request = await prisma.terminalWithdrawalRequest.findUnique({
      where: { id: requestId },
      select: { destination: true },
    });
    return {
      action: "reject",
      requestId: rejected.requestId,
      targetUserId: rejected.targetUserId,
      discordId: rejected.discordId,
      discordUsername: rejected.discordUsername,
      amountCents: rejected.amountCents,
      portfolioName: rejected.portfolioName,
      destination: request?.destination ?? "PLAYER",
    };
  }

  const request = await prisma.terminalWithdrawalRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      userId: true,
      portfolioId: true,
      amount: true,
      minecraftUsername: true,
      payoutFirmName: true,
      destination: true,
      meridianAccountNumberEncrypted: true,
      meridianAccountNumberLast4: true,
      meridianRecipientName: true,
      status: true,
      payoutStage: true,
      payoutRoute: true,
      payoutInitiatedAt: true,
      user: { select: { discordId: true, discordUsername: true } },
      portfolio: {
        select: {
          name: true,
          ownerType: true,
          businessAccount: { select: { minecraftFirmName: true } },
        },
      },
    },
  });
  if (!request || request.status !== "PENDING") throw new Error("WITHDRAWAL_NOT_FOUND");
  if (request.payoutStage === "COMPLETED") throw new Error("WITHDRAWAL_ALREADY_HANDLED");
  if (request.payoutStage === "RECONCILIATION") throw new Error("WITHDRAWAL_REQUIRES_REVIEW");

  const route = input.action === "send" ? "TREASURY" : "MERIDIAN";
  const businessInGameWithdrawal =
    request.destination === "PLAYER" && request.portfolio.ownerType === "BUSINESS";
  if (businessInGameWithdrawal && route === "MERIDIAN") {
    throw new Error("WITHDRAWAL_REQUIRES_TREASURY");
  }
  if (route === "MERIDIAN" && !isMeridianBusinessApiConfigured()) {
    throw new Error("MERIDIAN_NOT_CONFIGURED");
  }
  if (
    request.destination === "MERIDIAN" &&
    route === "TREASURY" &&
    (!isMeridianPersonalApiConfigured() || !isMeridianBusinessApiConfigured() || !isTreasuryDepositRoutingConfigured())
  ) {
    throw new Error("MERIDIAN_NOT_CONFIGURED");
  }
  if (request.destination === "MERIDIAN") {
    if (!request.meridianAccountNumberEncrypted || !request.meridianAccountNumberLast4) {
      throw new Error("MERIDIAN_RECIPIENT_NOT_LINKED");
    }
    await revalidateMeridianRecipient(request);
  }

  let businessFirmName: string | null = null;
  if (businessInGameWithdrawal && route === "TREASURY") {
    if (!request.payoutFirmName && request.payoutStage !== "READY") {
      await markWithdrawalReconciliation(request.id, "business_firm_recipient_missing_during_inflight_withdrawal");
      throw new Error("WITHDRAWAL_REQUIRES_REVIEW");
    }
    const configuredFirmName =
      request.payoutFirmName ?? request.portfolio.businessAccount?.minecraftFirmName?.trim() ?? "";
    if (!configuredFirmName) throw new Error("BUSINESS_FIRM_REQUIRED");
    let firm: Awaited<ReturnType<typeof fetchTreasuryFirmIdentity>>;
    try {
      firm = await fetchTreasuryFirmIdentity(configuredFirmName);
    } catch (error) {
      if (error instanceof TreasuryRoutingApiError && error.kind === "rejected") {
        throw new Error("BUSINESS_FIRM_NOT_FOUND");
      }
      throw error;
    }
    businessFirmName = firm.displayName;
    if (request.payoutFirmName !== businessFirmName) {
      await prisma.terminalWithdrawalRequest.updateMany({
        where: { id: request.id, status: "PENDING", payoutFirmName: request.payoutFirmName },
        data: { payoutFirmName: businessFirmName },
      });
    }
  }

  if (route === "TREASURY" && request.destination === "MERIDIAN") {
    const allowedStage = ["READY", "TREASURY_CUSTODIAN_IN_FLIGHT", "PERSONAL_TREASURY_FIRM_IN_FLIGHT"]
      .includes(request.payoutStage);
    if (!allowedStage) {
      if (request.payoutStage === "WAITING_PERSONAL_MERIDIAN_TRANSACTION" || request.payoutStage === "WAITING_BUSINESS_MERIDIAN_TRANSACTION") {
        const { markWithdrawalQueueMessageResolved } = await import("@/server/discord-withdrawal-queue.service");
        await markWithdrawalQueueMessageResolved({
          channelId: input.channelId,
          messageId: input.messageId,
          requestId,
          action: "pending",
          discordUsername: request.user.discordUsername,
          amount: formatDollarCents(amountCents(request.amount)),
        });
        return {
          action: input.action,
          requestId,
          targetUserId: request.userId,
          discordId: request.user.discordId,
          discordUsername: request.user.discordUsername,
          amountCents: amountCents(request.amount),
          portfolioName: request.portfolio.name,
          destination: request.destination,
          payoutMethod: "treasury_then_meridian",
          pending: true,
        };
      }
      throw new Error("WITHDRAWAL_ALREADY_PROCESSING");
    }
    await claimWithdrawalStage({
      requestId,
      stage: request.payoutStage === "PERSONAL_TREASURY_FIRM_IN_FLIGHT"
        ? "PERSONAL_TREASURY_FIRM_IN_FLIGHT"
        : "TREASURY_CUSTODIAN_IN_FLIGHT",
      route: "TREASURY",
      actorDiscordId,
      guildId: input.guildId,
      channelId: input.channelId,
      messageId: input.messageId,
      interactionId: input.interactionId,
      reason,
      canResume: true,
    });
    const result = await processRegularBankWithdrawal(requestId);
    if (result.status === "pending") {
      const { markWithdrawalQueueMessageResolved } = await import("@/server/discord-withdrawal-queue.service");
      await markWithdrawalQueueMessageResolved({
        channelId: input.channelId,
        messageId: input.messageId,
        requestId,
        action: "pending",
        discordUsername: request.user.discordUsername,
        amount: formatDollarCents(amountCents(request.amount)),
      });
    }
    return {
      action: input.action,
      requestId,
      targetUserId: request.userId,
      discordId: request.user.discordId,
      discordUsername: request.user.discordUsername,
      amountCents: amountCents(request.amount),
      portfolioName: request.portfolio.name,
      destination: request.destination,
      payoutMethod: "treasury_then_meridian",
      pending: result.status === "pending",
    };
  }

  const playerPayout = request.destination === "PLAYER";
  const payoutStage = route === "TREASURY"
    ? "TREASURY_PLAYER_IN_FLIGHT"
    : playerPayout
      ? "MERIDIAN_PLAYER_IN_FLIGHT"
      : "MERIDIAN_BANK_IN_FLIGHT";
  await claimWithdrawalStage({
    requestId,
    stage: payoutStage,
    route,
    actorDiscordId,
    guildId: input.guildId,
    channelId: input.channelId,
    messageId: input.messageId,
    interactionId: input.interactionId,
    reason,
    canResume: playerPayout,
  });

  let payoutTransactionId: string | null = null;
  try {
    if (route === "TREASURY" && playerPayout) {
      const accountId = await resolveRmaTreasuryAccountId();
      const payout = businessFirmName
        ? await transferBusinessFundsToFirm({
            fromAccountId: accountId,
            toFirm: businessFirmName,
            amount: formatDollarCents(amountCents(request.amount)),
            idempotencyKey: withdrawalIdempotency(request.id, "business-firm"),
          })
        : await transferBusinessFundsToPlayer({
            fromAccountId: accountId,
            toPlayerName: request.minecraftUsername,
            amount: formatDollarCents(amountCents(request.amount)),
            idempotencyKey: withdrawalIdempotency(request.id, "business-player"),
          });
      payoutTransactionId = payout.transactionId;
    } else if (route === "MERIDIAN" && playerPayout) {
      await revalidateMeridianPlayer({ userId: request.userId, minecraftUsername: request.minecraftUsername });
      const payout = await withdrawMeridianToPlayer({
        scope: "business",
        toPlayer: request.minecraftUsername,
        amountCents: amountCents(request.amount),
        memo: `RMA withdrawal ${request.id}`,
        idempotencyKey: meridianIdempotencyKey(`rma-withdrawal:${request.id}:meridian-player`),
      });
      payoutTransactionId = payout.transactionId;
    } else {
      const accountNumber = await revalidateMeridianRecipient(request);
      const payout = await transferMeridianToAccount({
        scope: "business",
        toAccountNumber: accountNumber,
        amountCents: amountCents(request.amount),
        memo: `RMA withdrawal ${request.id}`,
      });
      payoutTransactionId = payout.transactionId;
    }
  } catch (error) {
    await failWithdrawalStage(request.id, payoutStage, error);
    throw error;
  }

  if (payoutTransactionId) {
    await prisma.terminalWithdrawalRequest.updateMany({
      where: { id: request.id, status: "PENDING", payoutStage },
      data: {
        ...(route === "TREASURY" ? { rmaTreasuryTransactionId: BigInt(payoutTransactionId) } : {}),
        ...(route === "MERIDIAN" ? { businessMeridianTransferTransactionId: payoutTransactionId } : {}),
      },
    });
  }

  const payoutMethod = route === "TREASURY"
    ? businessFirmName
      ? "treasury_firm"
      : "treasury_player"
    : playerPayout
      ? "meridian_player"
      : "meridian_bank";
  const paid = await completeWithdrawalPayout(request.id, payoutMethod);
  return {
    action: input.action,
    requestId: paid.requestId,
    targetUserId: paid.targetUserId,
    discordId: paid.discordId,
    discordUsername: paid.discordUsername,
    amountCents: paid.amountCents,
    portfolioName: paid.portfolioName,
    destination: request.destination,
    payoutMethod,
  };
}

type MeridianDepositMatch = {
  userId: string;
  minecraftUsername: string;
  portfolioId: string;
  portfolioName: string;
  accountType: "PERSONAL" | "BUSINESS";
};

function accountLast4(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

function isIncomingTransfer(transaction: MeridianTransaction): boolean {
  return transaction.amountCents > 0 &&
    /deposit|credit|transfer|incoming|inbound|receive/i.test(`${transaction.type} ${transaction.description ?? ""}`);
}

async function getMeridianDepositMatch(transaction: MeridianTransaction): Promise<MeridianDepositMatch | null> {
  const last4 = accountLast4(transaction.counterpartyAccountNumber);
  if (!last4) return null;
  const [personalLinks, businessLinks] = await Promise.all([
    prisma.userTerminalSettings.findMany({
      where: { meridianAccountNumberEncrypted: { not: null }, meridianAccountNumberLast4: last4 },
      select: {
        defaultDepositPortfolioId: true,
        activeBusinessAccountId: true,
        meridianRecipientName: true,
        user: {
          select: {
            id: true,
            minecraftUsername: true,
            minecraftUuid: true,
            minecraftVerifiedAt: true,
          },
        },
      },
    }),
    prisma.terminalBusinessAccount.findMany({
      where: { meridianAccountNumberEncrypted: { not: null }, meridianAccountNumberLast4: last4 },
      select: {
        id: true,
        ownerUserId: true,
        defaultDepositPortfolioId: true,
        meridianRecipientName: true,
        owner: {
          select: {
            id: true,
            minecraftUsername: true,
            minecraftUuid: true,
            minecraftVerifiedAt: true,
            terminalSettings: { select: { activeBusinessAccountId: true } },
          },
        },
      },
    }),
  ]);
  const senderName = normalizedName(transaction.counterpartyName);
  const candidates: Array<{
    userId: string;
    minecraftUsername: string;
    accountType: "PERSONAL" | "BUSINESS";
    businessAccountId: string | null;
    activeBusinessAccountId: string | null;
    defaultPortfolioId: string | null;
    recipientName: string | null;
  }> = [];

  for (const link of personalLinks) {
    const user = link.user;
    if (!user.minecraftUsername || !user.minecraftUuid || !user.minecraftVerifiedAt) continue;
    if (senderName && normalizedName(link.meridianRecipientName) !== senderName) continue;
    candidates.push({
      userId: user.id,
      minecraftUsername: user.minecraftUsername,
      accountType: "PERSONAL",
      businessAccountId: null,
      activeBusinessAccountId: link.activeBusinessAccountId,
      defaultPortfolioId: link.defaultDepositPortfolioId,
      recipientName: link.meridianRecipientName,
    });
  }
  for (const link of businessLinks) {
    const user = link.owner;
    if (!user.minecraftUsername || !user.minecraftUuid || !user.minecraftVerifiedAt) continue;
    if (senderName && normalizedName(link.meridianRecipientName) !== senderName) continue;
    candidates.push({
      userId: user.id,
      minecraftUsername: user.minecraftUsername,
      accountType: "BUSINESS",
      businessAccountId: link.id,
      activeBusinessAccountId: user.terminalSettings?.activeBusinessAccountId ?? null,
      defaultPortfolioId: link.defaultDepositPortfolioId,
      recipientName: link.meridianRecipientName,
    });
  }

  let selected = candidates;
  if (candidates.length > 1) {
    const preferred = candidates.filter((candidate) =>
      candidate.accountType === "BUSINESS"
        ? candidate.businessAccountId === candidate.activeBusinessAccountId
        : !candidate.activeBusinessAccountId,
    );
    if (preferred.length === 1) selected = preferred;
  }
  if (selected.length !== 1) return null;
  const candidate = selected[0]!;
  const portfolioScope = candidate.accountType === "PERSONAL"
    ? { ownerType: "PERSONAL" as const, ownerUserId: candidate.userId, businessAccountId: null, status: "ACTIVE" as const }
    : { ownerType: "BUSINESS" as const, businessAccountId: candidate.businessAccountId!, status: "ACTIVE" as const };
  const portfolio = (candidate.defaultPortfolioId
    ? await prisma.terminalPortfolio.findFirst({
        where: { ...portfolioScope, id: candidate.defaultPortfolioId },
        select: { id: true, name: true },
      })
    : null) ?? await prisma.terminalPortfolio.findFirst({
      where: portfolioScope,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    });
  if (!portfolio) return null;
  return {
    userId: candidate.userId,
    minecraftUsername: candidate.minecraftUsername,
    portfolioId: portfolio.id,
    portfolioName: portfolio.name,
    accountType: candidate.accountType,
  };
}

async function noteMeridianDepositDetected(input: {
  transaction: MeridianTransaction;
  depositId: string;
  match: MeridianDepositMatch | null;
}): Promise<void> {
  const auditInput: WriteAuditLogInput = {
    targetUserId: input.match?.userId,
    action: "TERMINAL_MERIDIAN_DEPOSIT_DETECTED",
    entityType: "USER",
    entityId: input.depositId,
    description: input.match
      ? `Detected a ${formatDollarCents(input.transaction.amountCents)} Meridian deposit from ${input.match.minecraftUsername}`
      : `Detected an unmatched ${formatDollarCents(input.transaction.amountCents)} deposit in the RMA Meridian account`,
    metadata: {
      source: "CRON",
      severity: "action",
      outcome: input.match ? "MATCHED" : "UNMATCHED",
      meridianTransactionId: input.transaction.id,
      senderAccountLast4: accountLast4(input.transaction.counterpartyAccountNumber),
      senderName: input.transaction.counterpartyName,
      accountType: input.match?.accountType ?? null,
      userId: input.match?.userId ?? null,
      portfolioId: input.match?.portfolioId ?? null,
      portfolioName: input.match?.portfolioName ?? null,
      amount: formatDollarCents(input.transaction.amountCents),
      amountCents: input.transaction.amountCents,
      currency: "FLORIN",
    },
  };
  const { writeAuditLog } = await import("@/server/audit.service");
  await writeAuditLog(auditInput);
}

async function ingestBusinessMeridianTransactions(transactions: MeridianTransaction[]): Promise<number> {
  let created = 0;
  const bankAccountId = meridianBankAccountId("business");
  for (const transaction of transactions) {
    if (!isIncomingTransfer(transaction) || !isSettledTransaction(transaction)) continue;
    if (/rma withdrawal/i.test(transaction.description ?? "")) continue;
    try {
      const deposit = await prisma.terminalMeridianDeposit.create({
        data: {
          transactionId: transaction.id,
          bankAccountId,
          amount: centsDecimal(transaction.amountCents),
          amountCents: transaction.amountCents,
          senderAccountLast4: accountLast4(transaction.counterpartyAccountNumber),
          senderName: transaction.counterpartyName,
          status: "UNMATCHED",
        },
        select: { id: true },
      });
      created += 1;
      const match = await getMeridianDepositMatch(transaction);
      if (match) {
        await prisma.terminalMeridianDeposit.updateMany({
          where: { id: deposit.id, status: "UNMATCHED" },
          data: {
            userId: match.userId,
            portfolioId: match.portfolioId,
            accountType: match.accountType,
            minecraftUsername: match.minecraftUsername,
            status: "PENDING_MERIDIAN_WITHDRAWAL",
          },
        });
      }
      await noteMeridianDepositDetected({ transaction, depositId: deposit.id, match });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  return created;
}

async function matchUnallocatedMeridianDeposits(): Promise<number> {
  const unmatched = await prisma.terminalMeridianDeposit.findMany({
    where: { status: "UNMATCHED", senderAccountLast4: { not: null } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 25,
  });
  let matched = 0;
  for (const deposit of unmatched) {
    const transaction: MeridianTransaction = {
      id: deposit.transactionId,
      accountId: String(deposit.bankAccountId),
      type: "transfer",
      amountCents: deposit.amountCents,
      description: null,
      createdAt: deposit.createdAt.toISOString(),
      settledAt: null,
      status: null,
      counterpartyName: deposit.senderName,
      counterpartyAccountNumber: deposit.senderAccountLast4,
    };
    const match = await getMeridianDepositMatch(transaction);
    if (!match) continue;
    const changed = await prisma.terminalMeridianDeposit.updateMany({
      where: { id: deposit.id, status: "UNMATCHED" },
      data: {
        userId: match.userId,
        portfolioId: match.portfolioId,
        accountType: match.accountType,
        minecraftUsername: match.minecraftUsername,
        status: "PENDING_MERIDIAN_WITHDRAWAL",
      },
    });
    if (changed.count === 1) matched += 1;
  }
  return matched;
}

async function hasLegacyTseTransferInProgress(): Promise<boolean> {
  return Boolean(await prisma.terminalDepositTransfer.findFirst({
    where: {
      OR: [
        { status: { in: ["PENDING_BUSINESS_TRANSFER", "BUSINESS_TRANSFER_IN_FLIGHT", "PENDING_PERSONAL_TRANSFER", "PERSONAL_TRANSFER_IN_FLIGHT", "PENDING_TSE_CONFIRMATION"] } },
        { status: "RECONCILIATION", failureCode: "tse_balance_not_confirmed", personalTransferTxnId: { not: null } },
      ],
    },
    select: { id: true },
  }));
}

async function creditConfirmedMeridianDeposit(
  depositId: string,
  balance: { accountId: string; cashCents: number },
): Promise<boolean> {
  const result = await prisma.$transaction(async (tx) => {
    const deposit = await tx.terminalMeridianDeposit.findUnique({ where: { id: depositId } });
    if (!deposit || deposit.status !== "PENDING_TSE_CONFIRMATION") return null;
    if (
      !deposit.userId || !deposit.portfolioId || !deposit.minecraftUsername ||
      !deposit.tseAccountId || deposit.tseAccountId.toLowerCase() !== balance.accountId.toLowerCase() ||
      deposit.tseBalanceBefore == null || balance.cashCents < Number(deposit.tseBalanceBefore.mul(100).toFixed(0)) + deposit.amountCents
    ) return null;
    const portfolio = await tx.terminalPortfolio.findFirst({
      where: {
        id: deposit.portfolioId,
        status: "ACTIVE",
        OR: [
          { ownerType: "PERSONAL", ownerUserId: deposit.userId, businessAccountId: null },
          { ownerType: "BUSINESS", businessAccount: { is: { ownerUserId: deposit.userId } } },
        ],
      },
      select: { id: true, name: true },
    });
    if (!portfolio) return null;
    const claimed = await tx.terminalMeridianDeposit.updateMany({
      where: { id: deposit.id, status: "PENDING_TSE_CONFIRMATION" },
      data: {
        status: "CREDITED",
        tseBalanceAfter: centsDecimal(balance.cashCents),
        lastTseCheckedAt: new Date(),
        creditedAt: new Date(),
        failureCode: null,
      },
    });
    if (claimed.count !== 1) return null;
    const amount = centsDecimal(deposit.amountCents);
    const cash = await tx.terminalPortfolioCashAccount.upsert({
      where: { portfolioId: portfolio.id },
      create: { portfolioId: portfolio.id, availableCash: amount, reservedCash: 0 },
      update: { availableCash: { increment: amount }, version: { increment: 1 } },
    });
    const ledgerKey = `meridian:${deposit.transactionId}`;
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: portfolio.id,
        cashAccountId: cash.id,
        amount,
        availableCashAfter: cash.availableCash,
        reservedCashAfter: cash.reservedCash,
        kind: "CASH_DEPOSIT",
        status: "POSTED",
        description: "Meridian Bank deposit",
        externalReference: ledgerKey,
        idempotencyKey: ledgerKey,
        actorUserId: deposit.userId,
        source: "meridian_bank_transfer",
      },
    });
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId: portfolio.id,
        kind: "CASH_DEPOSIT",
        occurredAt: new Date(),
        amount,
        description: "Cash deposit from Meridian Bank",
        cashAfter: cash.availableCash.add(cash.reservedCash),
      },
    });
    const auditInput: WriteAuditLogInput = {
      targetUserId: deposit.userId,
      action: "TERMINAL_MERIDIAN_DEPOSIT_CREDITED",
      entityType: "USER",
      entityId: deposit.id,
      description: `Credited ${formatDollarCents(deposit.amountCents)} to ${portfolio.name} after confirming the TSE custody balance`,
      metadata: {
        source: "CRON",
        severity: "action",
        outcome: "SUCCEEDED",
        meridianTransactionId: deposit.transactionId,
        meridianWithdrawalId: deposit.meridianWithdrawalId,
        treasuryTransferTransactionId: deposit.treasuryTransferTransactionId?.toString() ?? null,
        tseAccountId: balance.accountId,
        tseBalanceBefore: deposit.tseBalanceBefore.toFixed(2),
        tseBalanceAfter: formatDollarCents(balance.cashCents),
        tseBalanceIncreaseObserved: true,
        portfolioId: portfolio.id,
        portfolioName: portfolio.name,
        amount: formatDollarCents(deposit.amountCents),
        amountCents: deposit.amountCents,
        currency: "FLORIN",
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
    return { auditInput, auditMetadata };
  });
  if (!result) return false;
  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
  return true;
}

async function advanceOneMeridianDeposit(): Promise<"credited" | "pending" | "reconciliation" | "none"> {
  const deposit = await prisma.terminalMeridianDeposit.findFirst({
    where: {
      status: {
        in: ["PENDING_MERIDIAN_WITHDRAWAL", "MERIDIAN_WITHDRAWAL_IN_FLIGHT", "PENDING_TREASURY_TRANSFER", "TREASURY_TRANSFER_IN_FLIGHT", "PENDING_TSE_CONFIRMATION"],
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (!deposit) return "none";
  if (!deposit.userId || !deposit.portfolioId || !deposit.minecraftUsername) {
    await prisma.terminalMeridianDeposit.updateMany({
      where: { id: deposit.id, status: deposit.status },
      data: { status: "RECONCILIATION", failureCode: "matched_account_or_portfolio_missing" },
    });
    return "reconciliation";
  }

  if (deposit.status === "PENDING_MERIDIAN_WITHDRAWAL" || deposit.status === "MERIDIAN_WITHDRAWAL_IN_FLIGHT") {
    const depositSettlementConfigured = Boolean(
      process.env.ROBINHOOD_TREASURY_PERSONAL_API_KEY?.trim() &&
      process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim() &&
      process.env.ROBINHOOD_TSE_CUSTODY_API_KEY?.trim() &&
      process.env.ROBINHOOD_TSE_CUSTODY_ACCOUNT_ID?.trim() &&
      isMeridianBusinessApiConfigured(),
    );
    if (!depositSettlementConfigured) return "pending";
    const idem = deposit.meridianIdempotencyKey ?? meridianIdempotencyKey(`rma-meridian-deposit:${deposit.id}:custodian`);
    await prisma.terminalMeridianDeposit.updateMany({
      where: { id: deposit.id, status: deposit.status },
      data: { status: "MERIDIAN_WITHDRAWAL_IN_FLIGHT", meridianIdempotencyKey: idem, failureCode: null },
    });
    try {
      const result = await withdrawMeridianToPlayer({
        scope: "business",
        toPlayer: process.env.ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME?.trim() || "prv8",
        amountCents: deposit.amountCents,
        memo: `RMA deposit ${deposit.id}`,
        idempotencyKey: idem,
      });
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "MERIDIAN_WITHDRAWAL_IN_FLIGHT" },
        data: { status: "PENDING_TREASURY_TRANSFER", meridianWithdrawalId: result.transactionId },
      });
      const { writeAuditLog } = await import("@/server/audit.service");
      await writeAuditLog({
        targetUserId: deposit.userId,
        action: "TERMINAL_MERIDIAN_DEPOSIT_SENT_TO_CUSTODIAN",
        entityType: "USER",
        entityId: deposit.id,
        description: `Meridian deposit was received and sent to the RMA custodian for ${deposit.minecraftUsername}`,
        metadata: {
          source: "CRON",
          severity: "action",
          outcome: "SUCCEEDED",
          meridianTransactionId: deposit.transactionId,
          meridianWithdrawalId: result.transactionId,
          senderAccountLast4: deposit.senderAccountLast4,
          amount: formatDollarCents(deposit.amountCents),
          amountCents: deposit.amountCents,
          currency: "FLORIN",
        },
      });
      return "pending";
    } catch (error) {
      const retryable = error instanceof MeridianApiError && error.kind === "unavailable";
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "MERIDIAN_WITHDRAWAL_IN_FLIGHT" },
        data: {
          status: retryable ? "PENDING_MERIDIAN_WITHDRAWAL" : "RECONCILIATION",
          failureCode: error instanceof MeridianApiError ? `meridian_${error.status ?? error.kind}` : "meridian_withdrawal_error",
        },
      });
      return retryable ? "pending" : "reconciliation";
    }
  }

  if (deposit.status === "PENDING_TREASURY_TRANSFER" || deposit.status === "TREASURY_TRANSFER_IN_FLIGHT") {
    if (await hasLegacyTseTransferInProgress()) return "pending";
    let baselineAccountId = deposit.tseAccountId;
    let baselineCents = deposit.tseBalanceBefore == null
      ? null
      : Number(deposit.tseBalanceBefore.mul(100).toFixed(0));
    if (deposit.status === "PENDING_TREASURY_TRANSFER") {
      let baseline: Awaited<ReturnType<typeof fetchTseCustodyCashBalance>>;
      try {
        baseline = await fetchTseCustodyCashBalance();
      } catch {
        return "pending";
      }
      const claimed = await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "PENDING_TREASURY_TRANSFER" },
        data: {
          status: "TREASURY_TRANSFER_IN_FLIGHT",
          tseAccountId: baseline.accountId,
          tseBalanceBefore: centsDecimal(baseline.cashCents),
          tseBalanceAfter: null,
          lastTseCheckedAt: new Date(),
          failureCode: null,
        },
      });
      if (claimed.count !== 1) return "pending";
      baselineAccountId = baseline.accountId;
      baselineCents = baseline.cashCents;
    }
    if (!baselineAccountId || baselineCents == null) {
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "TREASURY_TRANSFER_IN_FLIGHT" },
        data: { status: "RECONCILIATION", failureCode: "tse_baseline_missing" },
      });
      return "reconciliation";
    }
    try {
      const firmName = process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim();
      if (!firmName) throw new TreasuryRoutingApiError("The TSE firm is not configured.", "unavailable");
      const result = await transferPersonalFundsToFirm({
        toFirm: firmName,
        amount: formatDollarCents(deposit.amountCents),
        idempotencyKey: withdrawalIdempotency(deposit.id, "meridian-personal-tse"),
      });
      const settledAt = new Date(result.settledAt);
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "TREASURY_TRANSFER_IN_FLIGHT" },
        data: {
          status: "PENDING_TSE_CONFIRMATION",
          treasuryTransferTransactionId: BigInt(result.transactionId),
          treasuryTransferSettledAt: settledAt,
          lastTseCheckedAt: new Date(),
        },
      });
      return "pending";
    } catch (error) {
      const retryable = error instanceof TreasuryRoutingApiError && error.kind === "unavailable";
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "TREASURY_TRANSFER_IN_FLIGHT" },
        data: {
          status: retryable ? "PENDING_TREASURY_TRANSFER" : "RECONCILIATION",
          failureCode: error instanceof TreasuryRoutingApiError ? `treasury_${error.status ?? error.kind}` : "treasury_transfer_error",
        },
      });
      return retryable ? "pending" : "reconciliation";
    }
  }

  if (deposit.status === "PENDING_TSE_CONFIRMATION") {
    let balance: Awaited<ReturnType<typeof fetchTseCustodyCashBalance>>;
    try {
      balance = await fetchTseCustodyCashBalance();
    } catch {
      return "pending";
    }
    const before = deposit.tseBalanceBefore == null ? null : Number(deposit.tseBalanceBefore.mul(100).toFixed(0));
    if (before == null || deposit.tseAccountId?.toLowerCase() !== balance.accountId.toLowerCase()) {
      await prisma.terminalMeridianDeposit.updateMany({
        where: { id: deposit.id, status: "PENDING_TSE_CONFIRMATION" },
        data: { status: "RECONCILIATION", failureCode: before ? "tse_account_changed" : "tse_baseline_missing" },
      });
      return "reconciliation";
    }
    if (balance.cashCents >= before + deposit.amountCents) {
      return (await creditConfirmedMeridianDeposit(deposit.id, balance)) ? "credited" : "pending";
    }
    const checkedAt = new Date();
    const startedAt = deposit.treasuryTransferSettledAt ?? deposit.updatedAt;
    const timedOut = checkedAt.getTime() - startedAt.getTime() >= 5 * 60_000;
    await prisma.terminalMeridianDeposit.updateMany({
      where: { id: deposit.id, status: "PENDING_TSE_CONFIRMATION" },
      data: {
        status: timedOut ? "RECONCILIATION" : "PENDING_TSE_CONFIRMATION",
        tseBalanceAfter: centsDecimal(balance.cashCents),
        lastTseCheckedAt: checkedAt,
        failureCode: timedOut ? "tse_balance_not_confirmed" : null,
      },
    });
    return timedOut ? "reconciliation" : "pending";
  }
  return "pending";
}

async function blockStaleWithdrawalSideEffects(): Promise<number> {
  const cutoff = new Date(Date.now() - 2 * 60_000);
  const inflight = await prisma.terminalWithdrawalRequest.updateMany({
    where: {
      status: "PENDING",
      updatedAt: { lt: cutoff },
      payoutStage: { in: ["MERIDIAN_BANK_IN_FLIGHT", "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT", "BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT"] },
    },
    data: { payoutStage: "RECONCILIATION", payoutFailureCode: "transfer_outcome_unknown_after_interruption" },
  });
  const waitingCutoff = new Date(Date.now() - WITHDRAWAL_SETTLEMENT_WINDOW_MS);
  const waiting = await prisma.terminalWithdrawalRequest.updateMany({
    where: {
      status: "PENDING",
      payoutStage: { in: ["WAITING_PERSONAL_MERIDIAN_TRANSACTION", "WAITING_BUSINESS_MERIDIAN_TRANSACTION"] },
      payoutInitiatedAt: { lt: waitingCutoff },
    },
    data: { payoutStage: "RECONCILIATION", payoutFailureCode: "expected_meridian_transaction_not_seen" },
  });
  return inflight.count + waiting.count;
}

async function matchWaitingWithdrawal(input: {
  stage: "WAITING_PERSONAL_MERIDIAN_TRANSACTION" | "WAITING_BUSINESS_MERIDIAN_TRANSACTION";
  transactions: MeridianTransaction[];
  expectedCounterpartyName: string;
}): Promise<{
  requestId: string;
  transactionId: string;
  expectedStage: "WAITING_PERSONAL_MERIDIAN_TRANSACTION" | "WAITING_BUSINESS_MERIDIAN_TRANSACTION" | "RECONCILIATION";
  outgoingStage: "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT" | "BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT";
} | null> {
  const requestsWhere = input.stage === "WAITING_PERSONAL_MERIDIAN_TRANSACTION"
    ? {
        status: "PENDING" as const,
        OR: [
          { payoutStage: input.stage },
          {
            payoutStage: "RECONCILIATION" as const,
            payoutFailureCode: "expected_meridian_transaction_not_seen",
            personalTreasuryTransactionId: { not: null },
            personalMeridianTransactionId: null,
          },
        ],
      }
    : { status: "PENDING" as const, payoutStage: input.stage };
  const requests = await prisma.terminalWithdrawalRequest.findMany({
    where: requestsWhere,
    orderBy: [{ payoutInitiatedAt: "asc" }, { createdAt: "asc" }],
    take: 25,
    select: { id: true, amount: true, payoutInitiatedAt: true, payoutStage: true },
  });
  const transactionField = input.stage === "WAITING_PERSONAL_MERIDIAN_TRANSACTION"
    ? "personalMeridianTransactionId" as const
    : "businessMeridianIncomingTransactionId" as const;
  const transactionIds = input.transactions.map((transaction) => transaction.id);
  const previouslyUsed = transactionIds.length
    ? await prisma.terminalWithdrawalRequest.findMany({
        where: { [transactionField]: { in: transactionIds } },
        select: { [transactionField]: true },
      })
    : [];
  const usedIds = new Set(previouslyUsed.map((row) => row[transactionField] as string | null).filter(Boolean));
  const matches: Array<{
    requestId: string;
    transactionId: string;
    expectedStage: "WAITING_PERSONAL_MERIDIAN_TRANSACTION" | "WAITING_BUSINESS_MERIDIAN_TRANSACTION" | "RECONCILIATION";
  }> = [];
  for (const request of requests) {
    const cents = amountCents(request.amount);
    const pendingTxns = input.transactions.filter((transaction) => {
      const transactionText = normalizedName(`${transaction.description ?? ""} ${transaction.counterpartyName ?? ""}`);
      const hasRequestRef = transactionText.includes(normalizedName(request.id));
      const hasExpectedCounterparty = transactionText.includes(normalizedName(input.expectedCounterpartyName));
      const transactionTime = new Date(transaction.createdAt).getTime();
      const initiatedAt = request.payoutInitiatedAt?.getTime();
      const withinPayoutWindow = initiatedAt === undefined || (
        transactionTime >= initiatedAt - 60_000 &&
        transactionTime <= initiatedAt + WITHDRAWAL_SETTLEMENT_WINDOW_MS
      );
      return !usedIds.has(transaction.id) && isIncomingTransfer(transaction) && isSettledTransaction(transaction) && transaction.amountCents === cents && withinPayoutWindow && (hasRequestRef || hasExpectedCounterparty);
    });
    if (pendingTxns.length === 1) {
      matches.push({
        requestId: request.id,
        transactionId: pendingTxns[0]!.id,
        expectedStage: request.payoutStage === "RECONCILIATION" ? "RECONCILIATION" : input.stage,
      });
    }
  }
  const uniqueTransactions = new Set(matches.map((match) => match.transactionId));
  if (matches.length !== 1 || uniqueTransactions.size !== 1) return null;
  const match = matches[0]!;
  const outgoingStage = input.stage === "WAITING_PERSONAL_MERIDIAN_TRANSACTION"
    ? "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT"
    : "BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT";
  const changed = await prisma.terminalWithdrawalRequest.updateMany({
    where: {
      id: match.requestId,
      status: "PENDING",
      payoutStage: match.expectedStage,
      [transactionField]: null,
      ...(match.expectedStage === "RECONCILIATION"
        ? {
            payoutFailureCode: "expected_meridian_transaction_not_seen",
            personalTreasuryTransactionId: { not: null },
          }
        : {}),
    },
    data: {
      payoutStage: outgoingStage,
      [transactionField]: match.transactionId,
      payoutInitiatedAt: new Date(),
      payoutFailureCode: null,
    },
  });
  if (changed.count !== 1) return null;
  return {
    ...match,
    outgoingStage,
  };
}

async function advanceLinkedBankWithdrawal(input: {
  matched: { requestId: string; outgoingStage: "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT" | "BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT" };
}): Promise<"paid" | "pending" | "reconciliation"> {
  const request = await prisma.terminalWithdrawalRequest.findUnique({
    where: { id: input.matched.requestId },
    select: {
      id: true,
      userId: true,
      portfolioId: true,
      amount: true,
      minecraftUsername: true,
      meridianAccountNumberEncrypted: true,
      meridianAccountNumberLast4: true,
      meridianRecipientName: true,
      status: true,
      payoutInitiatedByDiscordId: true,
      payoutGuildId: true,
      payoutInteractionId: true,
      payoutReason: true,
      payoutStage: true,
      user: { select: { discordId: true, discordUsername: true } },
      portfolio: { select: { name: true } },
    },
  });
  if (!request || request.status !== "PENDING") return "pending";
  const amount = amountCents(request.amount);
  try {
    if (input.matched.outgoingStage === "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT") {
      const result = await transferMeridianToAccount({
        scope: "personal",
        toBankAccountId: meridianBankAccountId("business"),
        amountCents: amount,
        memo: `RMA withdrawal ${request.id}`,
      });
      await prisma.terminalWithdrawalRequest.updateMany({
        where: { id: request.id, status: "PENDING", payoutStage: "PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT" },
        data: {
          payoutStage: "WAITING_BUSINESS_MERIDIAN_TRANSACTION",
          personalMeridianTransferTransactionId: result.transactionId,
          payoutInitiatedAt: new Date(),
        },
      });
      return "pending";
    }

    const accountNumber = await revalidateMeridianRecipient(request);
    const result = await transferMeridianToAccount({
      scope: "business",
      toAccountNumber: accountNumber,
      amountCents: amount,
      memo: `RMA withdrawal ${request.id}`,
    });
    await prisma.terminalWithdrawalRequest.updateMany({
      where: { id: request.id, status: "PENDING", payoutStage: "BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT" },
      data: { businessMeridianTransferTransactionId: result.transactionId },
    });
    await completeWithdrawalPayout(request.id, "meridian_linked_bank");
    return "paid";
  } catch (error) {
    await failWithdrawalStage(request.id, input.matched.outgoingStage, error, true);
    return "reconciliation";
  }
}

async function runMeridianTreasuryLock<T>(work: () => Promise<T>): Promise<T | null> {
  const treasuryAccountId = await resolveRmaTreasuryAccountId();
  await prisma.terminalTreasuryPollingCursor.upsert({
    where: { treasuryAccountId },
    create: { treasuryAccountId, cursor: 0n },
    update: {},
  });
  const now = new Date();
  const lockToken = crypto.randomUUID();
  const claimed = await prisma.terminalTreasuryPollingCursor.updateMany({
    where: {
      treasuryAccountId,
      OR: [{ transferLockUntil: null }, { transferLockUntil: { lt: now } }],
    },
    data: { transferLockToken: lockToken, transferLockUntil: new Date(now.getTime() + 3 * 60_000) },
  });
  if (claimed.count !== 1) return null;
  try {
    return await work();
  } finally {
    await prisma.terminalTreasuryPollingCursor.updateMany({
      where: { treasuryAccountId, transferLockToken: lockToken },
      data: { transferLockToken: null, transferLockUntil: null },
    });
  }
}

export async function pollTerminalMeridianFlows(): Promise<{
  ok: boolean;
  status?: string;
  newDeposits?: number;
  newlyMatched?: number;
  depositAdvance?: string;
  withdrawalAdvance?: string;
  staleWithdrawals?: number;
}> {
  if (isPaperTradingEnabled()) return { ok: true, status: "paper_trading_enabled" };
  if (!isDatabaseConfigured()) return { ok: false, status: "database_unavailable" };
  if (!isMeridianBusinessApiConfigured()) return { ok: true, status: "not_configured" };

  await prisma.terminalMeridianPollState.upsert({
    where: { id: "rma" },
    create: { id: "rma" },
    update: {},
  });
  const now = new Date();
  const pollToken = crypto.randomUUID();
  const pollState = await prisma.terminalMeridianPollState.findUniqueOrThrow({ where: { id: "rma" } });
  if (pollState.lastPolledAt && now.getTime() - pollState.lastPolledAt.getTime() < 25_000) {
    return { ok: true, status: "throttled" };
  }
  const pollLock = await prisma.terminalMeridianPollState.updateMany({
    where: {
      id: "rma",
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
    data: { lockToken: pollToken, lockedUntil: new Date(now.getTime() + 2 * 60_000) },
  });
  if (pollLock.count !== 1) return { ok: true, status: "already_running" };

  try {
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString().slice(0, 10);
    const businessTransactions: MeridianTransaction[] = [];
    let offset = 0;
    for (let page = 0; page < 10; page += 1) {
      const feed = await fetchMeridianTransactions({ scope: "business", startDate, limit: 200, offset });
      businessTransactions.push(...feed.transactions);
      offset += feed.transactions.length;
      if (!feed.transactions.length || offset >= feed.total) break;
    }
    const personalTransactions: MeridianTransaction[] = [];
    if (isMeridianPersonalApiConfigured()) {
      let personalOffset = 0;
      for (let page = 0; page < 10; page += 1) {
        const feed = await fetchMeridianTransactions({ scope: "personal", startDate, limit: 200, offset: personalOffset });
        personalTransactions.push(...feed.transactions);
        personalOffset += feed.transactions.length;
        if (!feed.transactions.length || personalOffset >= feed.total) break;
      }
    }
    const newDeposits = await ingestBusinessMeridianTransactions(businessTransactions);
    const newlyMatched = await matchUnallocatedMeridianDeposits();
    const staleWithdrawals = await blockStaleWithdrawalSideEffects();
    const custodianPlayerName = process.env.ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME?.trim() || "prv8";

    const personalMatch = isMeridianPersonalApiConfigured()
      ? await matchWaitingWithdrawal({
          stage: "WAITING_PERSONAL_MERIDIAN_TRANSACTION",
          transactions: personalTransactions,
          expectedCounterpartyName: custodianPlayerName,
        })
      : null;
    const businessMatch = await matchWaitingWithdrawal({
      stage: "WAITING_BUSINESS_MERIDIAN_TRANSACTION",
      transactions: businessTransactions,
      expectedCounterpartyName: custodianPlayerName,
    });

    const withdrawalAdvance = personalMatch
      ? await advanceLinkedBankWithdrawal({ matched: personalMatch })
      : businessMatch
        ? await advanceLinkedBankWithdrawal({ matched: businessMatch })
        : "none";

    const depositAdvance = await runMeridianTreasuryLock(async () => advanceOneMeridianDeposit());
    return {
      ok: true,
      newDeposits,
      newlyMatched,
      depositAdvance: depositAdvance ?? "locked",
      withdrawalAdvance,
      staleWithdrawals,
    };
  } finally {
    await prisma.terminalMeridianPollState.updateMany({
      where: { id: "rma", lockToken: pollToken },
      data: { lockToken: null, lockedUntil: null, lastPolledAt: new Date() },
    });
  }
}
