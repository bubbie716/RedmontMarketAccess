import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { RobinhoodUser } from "@/lib/auth/types";
import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import type {
  HomeCashActivityRecord,
  HomePendingWithdrawalRequest,
  TerminalCashFlowRecord,
} from "@/lib/terminal/types";
import { prisma, isDatabaseConfigured } from "@/server/db";
import { assertLiveCashOperationsEnabled, isPaperTradingEnabled } from "@/server/paper-trading-mode.service";
import { getRmaDiscordBotPermission } from "@/server/discord-bot-config";
import { assertUserRateLimit } from "@/server/rate-limit.service";
import {
  assertRmaUserMutationAllowed,
  RmaMutationGuardError,
  type RmaMutationKind,
} from "@/server/terminal-mutation-guard.service";
import {
  getOwnedTerminalPortfolioForUser,
  resolveTerminalPortfolioId,
} from "@/lib/terminal/terminal-portfolio.service";
import {
  fetchTreasuryTransactionFeed,
  isTreasuryBusinessApiConfigured,
  lookupTreasuryPlayer,
  resolveRmaTreasuryAccountId,
  TreasuryApiError,
  type TreasuryTransaction,
} from "@/server/democracycraft-treasury-api";
import {
  fetchTreasuryDepositRoutingIdentities,
  fetchTreasuryFirmIdentity,
  isTreasuryDepositRoutingConfigured,
  TreasuryRoutingApiError,
  transferBusinessFundsToPlayer,
  transferPersonalFundsToFirm,
} from "@/server/treasury-deposit-routing-api";
import {
  fetchTseCustodyCashBalance,
  isTseCustodyApiConfigured,
  TseCustodyApiError,
} from "@/server/tse-custody-api";
import { getMeridianLinkForPortfolio } from "@/server/meridian-account-link.service";

const VERIFICATION_LIFETIME_MS = 15 * 60_000;
const EXPIRED_CODE_GRACE_MS = 5 * 60_000;
const FEED_PAGE_LIMIT = 20;
const TRANSFER_ATTEMPT_STALE_MS = 2 * 60_000;
const TRANSFER_ROUTING_LOCK_MS = 3 * 60_000;
const TSE_CONFIRMATION_TIMEOUT_MS = 5 * 60_000;

export class CashManagementError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "CashManagementError";
  }
}

function requireDatabase(): void {
  if (!isDatabaseConfigured()) {
    throw new CashManagementError("Account records are temporarily unavailable.", "DATABASE_UNAVAILABLE");
  }
}

async function assertCashMutationAllowed(
  userId: string,
  mutation: Extract<RmaMutationKind, "transfer" | "withdrawal">,
  client?: Prisma.TransactionClient,
): Promise<void> {
  try {
    await assertRmaUserMutationAllowed(userId, mutation, client);
  } catch (error) {
    if (error instanceof RmaMutationGuardError) {
      throw new CashManagementError(error.message, error.code);
    }
    throw error;
  }
}

export function parseDollarCents(value: string | number): number | null {
  const normalized = String(value).trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function formatDollarCents(cents: number): string {
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

function centsDecimal(cents: number): Prisma.Decimal {
  return new Prisma.Decimal(formatDollarCents(cents));
}

function transactionCents(value: string): number | null {
  const normalized = value.trim().replace(/^\+/, "");
  if (normalized.startsWith("-")) return null;
  return parseDollarCents(normalized);
}

function normalizeMinecraftUsername(value: string): string {
  const username = value.trim();
  if (
    username.length < 1 ||
    username.length > 32 ||
    !/^[.]?[A-Za-z0-9_ ]+$/.test(username) ||
    username.startsWith(" ") ||
    username.endsWith(" ")
  ) {
    throw new CashManagementError(
      "Enter the Minecraft username exactly as it appears on the server. Bedrock players should include the leading dot.",
      "INVALID_MINECRAFT_USERNAME",
    );
  }
  return username;
}

async function resolveUserPortfolio(user: RobinhoodUser, requestedId?: string | null) {
  const portfolioId = await resolveTerminalPortfolioId(user, requestedId);
  if (!portfolioId) {
    throw new CashManagementError(
      "Create a portfolio before setting up deposits or withdrawals.",
      "PORTFOLIO_REQUIRED",
    );
  }
  return portfolioId;
}

async function resolveUserPersonalPortfolio(user: RobinhoodUser) {
  const portfolio = await prisma.terminalPortfolio.findFirst({
    where: {
      ownerUserId: user.id,
      ownerType: "PERSONAL",
      status: "ACTIVE",
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  if (!portfolio) {
    throw new CashManagementError(
      "Create a personal portfolio before linking your Minecraft account.",
      "PORTFOLIO_REQUIRED",
    );
  }
  return portfolio.id;
}

function toSafeTreasuryMessage(error: unknown): string {
  if (error instanceof TreasuryRoutingApiError || error instanceof TseCustodyApiError) {
    return "Deposits are temporarily paused while RMA checks its Treasury and TSE connections.";
  }
  if (error instanceof TreasuryApiError) {
    if (error.status === 429) return "Treasury is busy. Please try again in a few minutes.";
    if (error.status === 401 || error.status === 403) {
      return "The deposit connection is temporarily unavailable. Please contact support.";
    }
    if (/username could not be verified/i.test(error.message)) return error.message;
    return "The deposit connection is temporarily unavailable. Please try again or contact support.";
  }
  return "The deposit connection is temporarily unavailable. Please contact support.";
}

type DepositRoutingReady = {
  businessAccountId: bigint;
};

function logDepositReadinessFailure(stage: string, error: unknown): void {
  const details: Record<string, string | number> = { stage };

  if (error instanceof TreasuryRoutingApiError || error instanceof TseCustodyApiError || error instanceof TreasuryApiError) {
    details.errorType = error.name;
    if (error.status !== null) details.status = error.status;
    if (error instanceof TseCustodyApiError) details.reason = error.message;
    if (error instanceof TseCustodyApiError && error.safeDetail) {
      details.safeDetail = error.safeDetail;
    }
  } else if (error instanceof CashManagementError) {
    details.errorType = error.name;
    details.code = error.code;
  } else if (error instanceof Error) {
    details.errorType = error.name;
  } else {
    details.errorType = "UnknownError";
  }

  // Keep credentials, response bodies, player names, and account IDs out of logs.
  console.error("RMA deposit readiness check failed", details);
}

async function checkDepositReadinessStage<T>(
  stage: string,
  check: () => Promise<T>,
): Promise<T> {
  try {
    return await check();
  } catch (error) {
    logDepositReadinessFailure(stage, error);
    throw error;
  }
}

async function assertDepositRoutingReady(): Promise<DepositRoutingReady> {
  const custodianPlayerName =
    process.env.ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME?.trim() || "prv8";
  const tseFirmName = process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim();
  if (
    !isTreasuryDepositRoutingConfigured() ||
    !isTseCustodyApiConfigured() ||
    !tseFirmName
  ) {
    throw new CashManagementError(
      "Deposits are temporarily unavailable while the Treasury and TSE connections are being configured.",
      "DEPOSIT_ROUTING_NOT_CONFIGURED",
    );
  }

  try {
    const [businessAccountId, identities, tseFirm] = await Promise.all([
      checkDepositReadinessStage("rma_business_account_lookup", () => resolveRmaTreasuryAccountId()),
      checkDepositReadinessStage("treasury_key_identity_lookup", () =>
        fetchTreasuryDepositRoutingIdentities(custodianPlayerName),
      ),
      checkDepositReadinessStage("tse_firm_lookup", () => fetchTreasuryFirmIdentity(tseFirmName)),
    ]);
    await checkDepositReadinessStage("tse_custody_balance_lookup", () => fetchTseCustodyCashBalance());
    if (tseFirm.displayName.toLowerCase() !== tseFirmName.toLowerCase()) {
      const error = new CashManagementError(
        "The configured TSE firm name does not match the Treasury firm record.",
        "DEPOSIT_TSE_FIRM_MISMATCH",
      );
      logDepositReadinessFailure("tse_firm_identity_validation", error);
      throw error;
    }
    if (
      identities.personal.keyType !== "PERSONAL" ||
      identities.personal.ownerUuid !== identities.custodian.playerUuid ||
      identities.personal.accountId !== identities.custodian.accountId ||
      identities.custodian.playerName.toLowerCase() !== custodianPlayerName.toLowerCase()
    ) {
      const error = new CashManagementError(
        "The personal Treasury key does not belong to the configured custodian player.",
        "DEPOSIT_CUSTODIAN_IDENTITY_MISMATCH",
      );
      logDepositReadinessFailure("custodian_identity_validation", error);
      throw error;
    }
    return { businessAccountId };
  } catch (error) {
    if (error instanceof CashManagementError) throw error;
    throw new CashManagementError(
      toSafeTreasuryMessage(error),
      "DEPOSIT_ROUTING_UNAVAILABLE",
    );
  }
}

export async function getTerminalCashManagementState(
  user: RobinhoodUser,
  requestedPortfolioId?: string | null,
  allowAnyOwnedPortfolio = false,
) {
  requireDatabase();
  const portfolioId = requestedPortfolioId
    ? allowAnyOwnedPortfolio
      ? (await getOwnedTerminalPortfolioForUser(user, requestedPortfolioId)).id
      : await resolveUserPortfolio(user, requestedPortfolioId)
    : null;
  const [depositInstruction, pendingWithdrawalRequests, cashAccount] = await Promise.all([
    prisma.terminalDepositInstruction.findFirst({
      where: {
        userId: user.id,
        status: { in: ["PENDING", "ROUTING"] },
        routingMode: "TSE_ROUTED",
        ...(portfolioId ? { portfolioId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, amountCents: true, portfolioId: true, createdAt: true, status: true },
    }),
    portfolioId
      ? prisma.terminalWithdrawalRequest.findMany({
          where: { userId: user.id, portfolioId, status: "PENDING" },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, amount: true, minecraftUsername: true, createdAt: true },
        })
      : Promise.resolve([]),
    portfolioId
      ? prisma.terminalPortfolioCashAccount.findUnique({ where: { portfolioId } })
      : Promise.resolve(null),
  ]);
  const depositTransfer =
    depositInstruction?.status === "ROUTING"
      ? await prisma.terminalDepositTransfer.findFirst({
          where: { sourceType: "DEPOSIT", sourceId: depositInstruction.id },
          select: { status: true, failureCode: true },
        })
      : null;
  const waitingForTseConfirmation =
    depositTransfer?.status === "PENDING_TSE_CONFIRMATION" ||
    (depositTransfer?.status === "RECONCILIATION" &&
      depositTransfer.failureCode === "tse_balance_not_confirmed");

  return {
    minecraftVerified: Boolean(user.minecraftVerifiedAt),
    minecraftUsername: user.minecraftVerifiedAt ? user.minecraftUsername : null,
    verificationAt: user.minecraftVerifiedAt ?? null,
    depositConnectionConfigured:
      isTreasuryDepositRoutingConfigured() &&
      isTseCustodyApiConfigured() &&
      Boolean(process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim()),
    portfolioId,
    availableCashCents: cashAccount ? Number(cashAccount.availableCash.mul(100).toFixed(0)) : 0,
    depositInstruction: depositInstruction
      ? {
          id: depositInstruction.id,
          amountCents: depositInstruction.amountCents,
          portfolioId: depositInstruction.portfolioId,
          createdAt: depositInstruction.createdAt.toISOString(),
          status: depositInstruction.status,
          routingStatus:
            depositTransfer?.status === "FAILED"
              ? ("FAILED" as const)
              : waitingForTseConfirmation
                ? ("WAITING_FOR_TSE" as const)
                : depositTransfer?.status === "RECONCILIATION"
                  ? ("RECONCILIATION" as const)
                  : ("PENDING" as const),
        }
      : null,
    pendingWithdrawalRequests: pendingWithdrawalRequests.map((request) => ({
      id: request.id,
      amountCents: Number(request.amount.mul(100).toFixed(0)),
      minecraftUsername: request.minecraftUsername,
      createdAt: request.createdAt.toISOString(),
    })),
  };
}

export async function getHomeCashManagementOverview(
  userId: string,
  portfolioIds: string[],
): Promise<{
  recentCashActivity: HomeCashActivityRecord[];
  pendingWithdrawalRequests: HomePendingWithdrawalRequest[];
}> {
  requireDatabase();
  if (portfolioIds.length === 0) {
    return { recentCashActivity: [], pendingWithdrawalRequests: [] };
  }

  const portfolioFilter = { portfolioId: { in: portfolioIds } };
  const [deposits, withdrawalActivity, transfers, pendingRequests] = await Promise.all([
    prisma.terminalPortfolioActivity.findMany({
      where: { ...portfolioFilter, kind: "CASH_DEPOSIT" },
      orderBy: { occurredAt: "desc" },
      take: 8,
      select: {
        id: true,
        portfolioId: true,
        occurredAt: true,
        amount: true,
        portfolio: { select: { name: true } },
      },
    }),
    prisma.terminalWithdrawalRequest.findMany({
      where: { ...portfolioFilter, userId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        portfolioId: true,
        createdAt: true,
        amount: true,
        status: true,
        portfolio: { select: { name: true } },
      },
    }),
    prisma.terminalCashLedgerEntry.findMany({
      where: {
        ...portfolioFilter,
        kind: "ADJUSTMENT",
        status: "POSTED",
        source: "customer_portfolio_transfer",
        amount: { lt: 0 },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        portfolioId: true,
        createdAt: true,
        amount: true,
        description: true,
        portfolio: { select: { name: true } },
      },
    }),
    prisma.terminalWithdrawalRequest.findMany({
      where: { ...portfolioFilter, userId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        portfolioId: true,
        createdAt: true,
        amount: true,
        payoutStage: true,
        portfolio: { select: { name: true } },
      },
    }),
  ]);

  const recentCashActivity: HomeCashActivityRecord[] = [
    ...deposits.map((deposit) => ({
      id: deposit.id,
      portfolioId: deposit.portfolioId,
      portfolioName: deposit.portfolio.name,
      kind: "deposit" as const,
      occurredAt: deposit.occurredAt.toISOString(),
      amountCents: Number(deposit.amount.mul(100).toFixed(0)),
      status: null,
    })),
    ...withdrawalActivity.map((request) => ({
      id: request.id,
      portfolioId: request.portfolioId,
      portfolioName: request.portfolio.name,
      kind: "withdrawal_request" as const,
      occurredAt: request.createdAt.toISOString(),
      amountCents: Number(request.amount.mul(100).toFixed(0)),
      status: request.status,
    })),
    ...transfers.map((transfer) => ({
      id: transfer.id,
      portfolioId: transfer.portfolioId,
      portfolioName: transfer.portfolio.name,
      kind: "transfer" as const,
      transferDirection: "out" as const,
      description: transfer.description,
      occurredAt: transfer.createdAt.toISOString(),
      amountCents: Number(transfer.amount.abs().mul(100).toFixed(0)),
      status: null,
    })),
  ]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .slice(0, 8);

  return {
    recentCashActivity,
    pendingWithdrawalRequests: pendingRequests.map((request) => ({
      id: request.id,
      portfolioId: request.portfolioId,
      portfolioName: request.portfolio.name,
      amountCents: Number(request.amount.mul(100).toFixed(0)),
      createdAt: request.createdAt.toISOString(),
      canCancel: request.payoutStage === "READY",
    })),
  };
}

export async function getTerminalCashFlowActivity(
  user: RobinhoodUser,
  requestedPortfolioId?: string | null,
): Promise<TerminalCashFlowRecord[]> {
  requireDatabase();
  const portfolioId = await resolveTerminalPortfolioId(user, requestedPortfolioId);
  if (!portfolioId) return [];

  const [deposits, withdrawals, transfers] = await Promise.all([
    prisma.terminalCashLedgerEntry.findMany({
      where: { portfolioId, kind: "CASH_DEPOSIT", status: "POSTED" },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, amount: true, createdAt: true },
    }),
    prisma.terminalWithdrawalRequest.findMany({
      where: { userId: user.id, portfolioId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, amount: true, createdAt: true, completedAt: true, status: true, payoutStage: true },
    }),
    prisma.terminalCashLedgerEntry.findMany({
      where: {
        portfolioId,
        kind: "ADJUSTMENT",
        status: "POSTED",
        source: "customer_portfolio_transfer",
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, amount: true, createdAt: true, description: true },
    }),
  ]);

  return [
    ...deposits.map((deposit) => ({
      id: deposit.id,
      kind: "deposit" as const,
      occurredAt: deposit.createdAt.toISOString(),
      amountCents: Number(deposit.amount.mul(100).toFixed(0)),
      status: null,
    })),
    ...withdrawals.map((request) => ({
      id: request.id,
      kind: "withdrawal_request" as const,
      occurredAt: (request.completedAt ?? request.createdAt).toISOString(),
      amountCents: Number(request.amount.mul(100).toFixed(0)),
      status: request.status,
      ...(request.status === "PENDING" ? { canCancel: request.payoutStage === "READY" } : {}),
    })),
    ...transfers.map((transfer) => ({
      id: transfer.id,
      kind: "transfer" as const,
      occurredAt: transfer.createdAt.toISOString(),
      amountCents: Number(transfer.amount.abs().mul(100).toFixed(0)),
      transferDirection: transfer.amount.isNegative() ? ("out" as const) : ("in" as const),
      description: transfer.description,
      status: null,
    })),
  ].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
}

export async function getMinecraftVerificationState(user: RobinhoodUser, challengeId?: string) {
  requireDatabase();
  const currentUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { minecraftUsername: true, minecraftUuid: true, minecraftVerifiedAt: true },
  });
  if (currentUser?.minecraftVerifiedAt) {
    const latestChallenge = await prisma.minecraftVerificationChallenge.findFirst({
      where: { userId: user.id, status: "VERIFIED" },
      orderBy: [{ verifiedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, amountCents: true },
    });
    const verificationTransfer = latestChallenge
      ? await prisma.terminalDepositTransfer.findFirst({
          where: {
            sourceType: "MINECRAFT_VERIFICATION",
            sourceId: latestChallenge.id,
          },
          select: {
            status: true,
            failureCode: true,
            portfolio: { select: { name: true } },
          },
        })
      : null;
    return {
      verified: true,
      minecraftUsername: currentUser.minecraftUsername,
      challenge: null,
      verificationPayment: latestChallenge
        ? {
            amountCents: latestChallenge.amountCents,
            status: verificationTransfer?.status ?? "UNKNOWN",
            failureCode: verificationTransfer?.failureCode ?? null,
            portfolioName: verificationTransfer?.portfolio.name ?? null,
          }
        : null,
    };
  }

  const challenge = await prisma.minecraftVerificationChallenge.findFirst({
    where: {
      userId: user.id,
      ...(challengeId ? { id: challengeId } : { status: { in: ["PENDING", "VERIFIED"] } }),
    },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge) {
    return {
      verified: false,
      minecraftUsername: null,
      challenge: null,
      verificationPayment: null,
    };
  }

  const expired = challenge.expiresAt.getTime() <= Date.now();
  return {
    verified: challenge.status === "VERIFIED",
    minecraftUsername: challenge.status === "VERIFIED" ? challenge.minecraftUsername : null,
    challenge: {
      id: challenge.id,
      status: challenge.status === "PENDING" && expired ? "EXPIRED" : challenge.status,
      minecraftUsername: challenge.minecraftUsername,
      amountCents: challenge.amountCents,
      expiresAt: challenge.expiresAt.toISOString(),
    },
    verificationPayment: null,
  };
}

export async function checkMinecraftVerificationNow(user: RobinhoodUser, challengeId: string) {
  assertLiveCashOperationsEnabled();
  requireDatabase();
  const challenge = await prisma.minecraftVerificationChallenge.findFirst({
    where: { id: challengeId, userId: user.id },
    select: { id: true, status: true, expiresAt: true },
  });
  if (!challenge) {
    throw new CashManagementError("Verification amount could not be found.", "CHALLENGE_NOT_FOUND");
  }
  if (challenge.status !== "PENDING" || challenge.expiresAt.getTime() <= Date.now()) {
    return { checked: true };
  }
  if (
    !isTreasuryDepositRoutingConfigured() ||
    !isTseCustodyApiConfigured() ||
    !process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim()
  ) {
    throw new CashManagementError(
      "The Treasury connection is unavailable. Please try again later.",
      "TREASURY_NOT_CONFIGURED",
    );
  }

  await assertDepositRoutingReady();
  try {
    await assertUserRateLimit(
      user.id,
      `minecraft-verification-check:${challenge.id}`,
      1,
      VERIFICATION_LIFETIME_MS + 60_000,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMITED") {
      throw new CashManagementError(
        "Check now has already been used for this verification amount.",
        "CHECK_ALREADY_USED",
      );
    }
    throw new CashManagementError(
      "Deposit checking is temporarily unavailable. Please try again later.",
      "DEPOSIT_CHECK_UNAVAILABLE",
    );
  }

  const result = await pollTreasuryDeposits();
  if (!result.ok) {
    throw new CashManagementError(
      "Deposit checking is temporarily unavailable. Please try again later.",
      "DEPOSIT_CHECK_UNAVAILABLE",
    );
  }
  return { checked: true };
}

export async function startMinecraftVerification(
  user: RobinhoodUser,
  input: { minecraftUsername: string },
) {
  assertLiveCashOperationsEnabled();
  requireDatabase();
  if (user.minecraftVerifiedAt) {
    return {
      verified: true,
      minecraftUsername: user.minecraftUsername,
      challenge: null,
      verificationPayment: null,
    };
  }
  const minecraftUsername = normalizeMinecraftUsername(input.minecraftUsername);
  const portfolioId = await resolveUserPersonalPortfolio(user);
  await assertDepositRoutingReady();
  await assertUserRateLimit(user.id, "minecraft-verification-start", 6, 60 * 60_000);

  let player: Awaited<ReturnType<typeof lookupTreasuryPlayer>>;
  try {
    await resolveRmaTreasuryAccountId();
    player = await lookupTreasuryPlayer(minecraftUsername);
  } catch (error) {
    throw new CashManagementError(toSafeTreasuryMessage(error), "TREASURY_LOOKUP_FAILED");
  }

  const alreadyLinked = await prisma.user.findUnique({
    where: { minecraftUuid: player.playerUuid },
    select: { id: true },
  });
  if (alreadyLinked) {
    throw new CashManagementError(
      "That Minecraft account is already linked to an RMA account.",
      "MINECRAFT_ACCOUNT_ALREADY_LINKED",
    );
  }

  const now = new Date();
  await prisma.minecraftVerificationChallenge.updateMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: new Date(now.getTime() - EXPIRED_CODE_GRACE_MS) },
      activeAmountCents: { not: null },
    },
    data: { status: "EXPIRED", activeAmountCents: null },
  });
  await prisma.minecraftVerificationChallenge.updateMany({
    where: {
      userId: user.id,
      status: "PENDING",
      activeAmountCents: { not: null },
    },
    data: { status: "EXPIRED", activeAmountCents: null },
  });

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const amountCents = crypto.randomInt(1, 1_001);
    const occupied = await prisma.minecraftVerificationChallenge.findUnique({
      where: { activeAmountCents: amountCents },
      select: { id: true },
    });
    if (occupied) continue;

    try {
      const challenge = await prisma.minecraftVerificationChallenge.create({
        data: {
          userId: user.id,
          portfolioId,
          minecraftUsername: player.playerName,
          minecraftUuid: player.playerUuid,
          amountCents,
          activeAmountCents: amountCents,
          expiresAt: new Date(now.getTime() + VERIFICATION_LIFETIME_MS),
        },
      });
      return {
        verified: false,
        minecraftUsername: null,
        challenge: {
          id: challenge.id,
          status: "PENDING" as const,
          minecraftUsername: challenge.minecraftUsername,
          amountCents: challenge.amountCents,
          expiresAt: challenge.expiresAt.toISOString(),
        },
      };
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new CashManagementError(
    "Verification amounts are temporarily busy. Please try again shortly.",
    "VERIFICATION_AMOUNTS_BUSY",
  );
}

export async function createTerminalDepositInstruction(
  user: RobinhoodUser,
  input: { portfolioId: string; amount: string },
) {
  assertLiveCashOperationsEnabled();
  requireDatabase();
  const linkedMinecraftAccount = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      minecraftUsername: true,
      minecraftUuid: true,
      minecraftVerifiedAt: true,
    },
  });
  if (
    !linkedMinecraftAccount?.minecraftVerifiedAt ||
    !linkedMinecraftAccount.minecraftUuid ||
    !linkedMinecraftAccount.minecraftUsername
  ) {
    throw new CashManagementError("Verify your Minecraft account before depositing.", "VERIFY_FIRST");
  }
  const amountCents = parseDollarCents(input.amount);
  if (!amountCents) {
    throw new CashManagementError("Enter a valid amount of at least $0.01.", "INVALID_AMOUNT");
  }
  const portfolioId = await resolveUserPortfolio(user, input.portfolioId);

  await assertDepositRoutingReady();

  const existing = await prisma.terminalDepositInstruction.findUnique({
    where: { activeUserId: user.id },
  });
  if (existing) {
    if (
      (existing.status === "PENDING" || existing.status === "ROUTING") &&
      existing.routingMode === "TSE_ROUTED" &&
      existing.amountCents === amountCents &&
      existing.portfolioId === portfolioId
    ) {
      return {
        id: existing.id,
        amountCents,
        command: `/db pay into RMA ${formatDollarCents(amountCents)}`,
        status: existing.status,
      };
    }
    throw new CashManagementError(
      "You already have a deposit command waiting to be paid. Use that command and wait for it to be credited before creating another.",
      "DEPOSIT_COMMAND_PENDING",
    );
  }

  const instruction = await prisma.terminalDepositInstruction.create({
    data: {
      userId: user.id,
      activeUserId: user.id,
      portfolioId,
      amount: centsDecimal(amountCents),
      amountCents,
      routingMode: "TSE_ROUTED",
    },
  });
  return {
    id: instruction.id,
    amountCents,
    command: `/db pay into RMA ${formatDollarCents(amountCents)}`,
    status: instruction.status,
  };
}

export async function createAdminDepositInstructionFromDiscord(input: {
  actorDiscordId: string;
  guildId: string | undefined;
  interactionId: string;
  targetUserId: string;
  portfolioId?: string | null;
  amount: string | number;
  reason: string;
}): Promise<{
  id: string;
  targetUserId: string;
  targetDiscordId: string;
  targetDiscordUsername: string;
  minecraftUsername: string;
  portfolioId: string | null;
  portfolioName: string | null;
  amountCents: number;
  command: string;
  routingMode: "RMA_PORTFOLIO" | "RMA_FIRM_ONLY";
  idempotentReplay: boolean;
}> {
  requireDatabase();
  const actorDiscordId = input.actorDiscordId.trim();
  const targetUserId = input.targetUserId.trim();
  const requestedPortfolioId = input.portfolioId?.trim() || null;
  const reason = input.reason.trim();
  if (!(await getRmaDiscordBotPermission(actorDiscordId, input.guildId))) throw new Error("FORBIDDEN");
  if (!/^\d{16,22}$/.test(input.interactionId)) {
    throw new CashManagementError("The Discord request could not be verified.", "INVALID_INTERACTION");
  }
  if (!targetUserId) {
    throw new CashManagementError("Choose an RMA account with a verified Minecraft username.", "INVALID_TARGET");
  }
  if (!reason || reason.length > 300) {
    throw new CashManagementError("Enter a reason up to 300 characters.", "INVALID_REASON");
  }
  const amountCents = parseDollarCents(input.amount);
  if (!amountCents) {
    throw new CashManagementError("Enter an amount from $0.01 to $99,999,999.99.", "INVALID_AMOUNT");
  }

  const routingMode = requestedPortfolioId ? "RMA_PORTFOLIO" : "RMA_FIRM_ONLY";
  try {
    const result = await prisma.$transaction(async (tx) => {
      const [target, actor, existing] = await Promise.all([
        tx.user.findUnique({
          where: { id: targetUserId },
          select: {
            id: true,
            discordId: true,
            discordUsername: true,
            minecraftUsername: true,
            minecraftUuid: true,
            minecraftVerifiedAt: true,
          },
        }),
        tx.user.findUnique({ where: { discordId: actorDiscordId }, select: { id: true } }),
        tx.terminalDepositInstruction.findUnique({ where: { activeUserId: targetUserId } }),
      ]);
      if (!target) throw new CashManagementError("I couldn’t find that RMA account.", "USER_NOT_FOUND");
      if (!target.minecraftVerifiedAt || !target.minecraftUuid || !target.minecraftUsername) {
        throw new CashManagementError(
          "The selected RMA account must have a verified Minecraft account before it can receive an admin deposit command.",
          "VERIFY_FIRST",
        );
      }

      let portfolio: { id: string; name: string } | null = null;
      if (requestedPortfolioId) {
        portfolio = await tx.terminalPortfolio.findFirst({
          where: {
            id: requestedPortfolioId,
            status: "ACTIVE",
            OR: [
              { ownerType: "PERSONAL", ownerUserId: target.id, businessAccountId: null },
              { ownerType: "BUSINESS", businessAccount: { is: { ownerUserId: target.id } } },
            ],
          },
          select: { id: true, name: true },
        });
        if (!portfolio) {
          throw new CashManagementError(
            "That active portfolio does not belong to the selected RMA account.",
            "PORTFOLIO_NOT_FOUND",
          );
        }
      }

      if (existing) {
        if (
          existing.status === "PENDING" &&
          existing.routingMode === routingMode &&
          existing.amountCents === amountCents &&
          existing.portfolioId === portfolio?.id &&
          existing.createdByDiscordId === actorDiscordId &&
          existing.reason === reason
        ) {
          return {
            instruction: existing,
            target,
            portfolioName: portfolio?.name ?? null,
            idempotentReplay: true,
            auditInput: null,
            auditMetadata: null,
          };
        }
        throw new CashManagementError(
          "That account already has a pending deposit command. Wait for it to be paid or canceled before creating another.",
          "DEPOSIT_COMMAND_PENDING",
        );
      }

      const instruction = await tx.terminalDepositInstruction.create({
        data: {
          userId: target.id,
          activeUserId: target.id,
          portfolioId: portfolio?.id ?? null,
          amount: centsDecimal(amountCents),
          amountCents,
          routingMode,
          createdByDiscordId: actorDiscordId,
          reason,
        },
      });
      const auditInput: WriteAuditLogInput = {
        actorUserId: actor?.id,
        actorDiscordId,
        targetUserId: target.id,
        action: "DISCORD_BOT_ADMIN_DEPOSIT_CREATED",
        entityType: "USER",
        entityId: instruction.id,
        description: portfolio
          ? `Created an RMA-only deposit command for ${formatDollarCents(amountCents)} to ${portfolio.name}`
          : `Created an unallocated RMA firm deposit command for ${formatDollarCents(amountCents)}`,
        metadata: {
          source: "DISCORD_BOT",
          severity: "action",
          outcome: "SUCCEEDED",
          interactionId: input.interactionId,
          depositInstructionId: instruction.id,
          createdByDiscordId: actorDiscordId,
          routingMode,
          reason,
          minecraftUsername: target.minecraftUsername,
          portfolioId: portfolio?.id ?? null,
          portfolioName: portfolio?.name ?? null,
          amount: formatDollarCents(amountCents),
          amountCents,
          currency: "FLORIN",
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
      return {
        instruction,
        target,
        portfolioName: portfolio?.name ?? null,
        idempotentReplay: false,
        auditInput,
        auditMetadata,
      };
    });

    if (result.auditInput && result.auditMetadata) {
      const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
      await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
    }
    return {
      id: result.instruction.id,
      targetUserId: result.target.id,
      targetDiscordId: result.target.discordId,
      targetDiscordUsername: result.target.discordUsername,
      minecraftUsername: result.target.minecraftUsername!,
      portfolioId: result.instruction.portfolioId,
      portfolioName: result.portfolioName,
      amountCents,
      command: `/db pay into RMA ${formatDollarCents(amountCents)}`,
      routingMode,
      idempotentReplay: result.idempotentReplay,
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      const existing = await prisma.terminalDepositInstruction.findUnique({
        where: { activeUserId: targetUserId },
      });
      if (
        existing?.status === "PENDING" &&
        existing.routingMode === routingMode &&
        existing.amountCents === amountCents &&
        existing.portfolioId === requestedPortfolioId &&
        existing.createdByDiscordId === actorDiscordId &&
        existing.reason === reason
      ) {
        const target = await prisma.user.findUniqueOrThrow({
          where: { id: targetUserId },
          select: { id: true, discordId: true, discordUsername: true, minecraftUsername: true },
        });
        const portfolio = existing.portfolioId
          ? await prisma.terminalPortfolio.findUnique({
              where: { id: existing.portfolioId },
              select: { name: true },
            })
          : null;
        return {
          id: existing.id,
          targetUserId: target.id,
          targetDiscordId: target.discordId,
          targetDiscordUsername: target.discordUsername,
          minecraftUsername: target.minecraftUsername!,
          portfolioId: existing.portfolioId,
          portfolioName: portfolio?.name ?? null,
          amountCents,
          command: `/db pay into RMA ${formatDollarCents(amountCents)}`,
          routingMode,
          idempotentReplay: true,
        };
      }
    }
    throw error;
  }
}

export async function cancelTerminalDepositInstruction(
  user: RobinhoodUser,
  input: { instructionId: string },
) {
  assertLiveCashOperationsEnabled();
  requireDatabase();
  const instructionId = input.instructionId.trim();
  if (!instructionId) {
    throw new CashManagementError("That deposit command is unavailable.", "DEPOSIT_COMMAND_NOT_ACTIVE");
  }

  const result = await prisma.$transaction(async (tx) => {
    const instruction = await tx.terminalDepositInstruction.findFirst({
      where: { id: instructionId, userId: user.id, routingMode: "TSE_ROUTED" },
      select: {
        id: true,
        portfolioId: true,
        amountCents: true,
        status: true,
        portfolio: { select: { name: true } },
      },
    });
    if (!instruction || instruction.status !== "PENDING") {
      throw new CashManagementError("That deposit command is no longer active.", "DEPOSIT_COMMAND_NOT_ACTIVE");
    }

    const cancelled = await tx.terminalDepositInstruction.updateMany({
      where: { id: instruction.id, userId: user.id, status: "PENDING", routingMode: "TSE_ROUTED" },
      data: { status: "CANCELLED", activeUserId: null },
    });
    if (cancelled.count !== 1) {
      throw new CashManagementError("That deposit command is no longer active.", "DEPOSIT_COMMAND_NOT_ACTIVE");
    }

    const auditInput: WriteAuditLogInput = {
      actorUserId: user.id,
      actorDiscordId: user.discordId,
      targetUserId: user.id,
      action: "TERMINAL_DEPOSIT_INSTRUCTION_CANCELLED",
      entityType: "USER",
      entityId: instruction.id,
      description: "Cancelled a pending deposit command",
      metadata: {
        source: "CUSTOMER_APP",
        severity: "action",
        outcome: "SUCCEEDED",
        instructionId: instruction.id,
        portfolioId: instruction.portfolioId,
        portfolioName: instruction.portfolio?.name ?? null,
        amount: formatDollarCents(instruction.amountCents),
        amountCents: instruction.amountCents,
        currency: "FLORIN",
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
    return { auditInput, auditMetadata };
  });

  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
  return { instructionId, status: "CANCELLED" as const };
}

export async function getTerminalWithdrawalOptions(
  user: RobinhoodUser,
  portfolioId: string,
): Promise<{
  meridianAvailable: boolean;
  meridianLast4: string | null;
  meridianRecipientName: string | null;
  inGameFirmName: string | null;
}> {
  requireDatabase();
  const portfolio = await getOwnedTerminalPortfolioForUser(user, portfolioId);
  const [meridianLink, portfolioDetails] = await Promise.all([
    getMeridianLinkForPortfolio(user.id, portfolio.id),
    prisma.terminalPortfolio.findFirst({
      where: { id: portfolio.id, ownerUserId: user.id, status: "ACTIVE" },
      select: {
        ownerType: true,
        businessAccount: { select: { minecraftFirmName: true } },
      },
    }),
  ]);
  return {
    meridianAvailable: meridianLink.destination === "MERIDIAN",
    meridianLast4: meridianLink.last4,
    meridianRecipientName: meridianLink.recipientName,
    inGameFirmName: portfolioDetails?.ownerType === "BUSINESS"
      ? portfolioDetails.businessAccount?.minecraftFirmName ?? null
      : null,
  };
}

export async function createManualWithdrawalRequest(
  user: RobinhoodUser,
  input: { portfolioId: string; amount: string; destination?: "PLAYER" | "MERIDIAN" },
) {
  assertLiveCashOperationsEnabled();
  requireDatabase();
  await assertCashMutationAllowed(user.id, "withdrawal");
  if (!user.minecraftVerifiedAt || !user.minecraftUsername) {
    throw new CashManagementError(
      "Verify your Minecraft account before requesting a withdrawal.",
      "VERIFY_FIRST",
    );
  }
  const amountCents = parseDollarCents(input.amount);
  if (!amountCents) {
    throw new CashManagementError("Enter a valid amount of at least $0.01.", "INVALID_AMOUNT");
  }
  const portfolioId = await resolveUserPortfolio(user, input.portfolioId);
  const destination = input.destination ?? "PLAYER";
  const meridianLink = destination === "MERIDIAN"
    ? await getMeridianLinkForPortfolio(user.id, portfolioId)
    : null;
  if (destination === "MERIDIAN" && (!meridianLink?.accountNumberEncrypted || !meridianLink.last4)) {
    throw new CashManagementError(
      "Meridian account linking is coming soon.",
      "MERIDIAN_ACCOUNT_NOT_LINKED",
    );
  }
  const amount = centsDecimal(amountCents);

  try {
    const result = await prisma.$transaction(async (tx) => {
      await assertCashMutationAllowed(user.id, "withdrawal", tx);
      const changed = await tx.terminalPortfolioCashAccount.updateMany({
        where: {
          portfolioId,
          availableCash: { gte: amount },
        },
        data: {
          availableCash: { decrement: amount },
          reservedCash: { increment: amount },
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) {
        throw new CashManagementError(
          "That amount is greater than the available buying power in this portfolio.",
          "INSUFFICIENT_CASH",
        );
      }

      const cashAccount = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({
        where: { portfolioId },
      });
      const portfolio = await tx.terminalPortfolio.findUnique({
        where: { id: portfolioId },
        select: {
          id: true,
          name: true,
          ownerUserId: true,
          ownerType: true,
          status: true,
          businessAccount: { select: { minecraftFirmName: true } },
        },
      });
      if (!portfolio || portfolio.ownerUserId !== user.id || portfolio.status !== "ACTIVE") {
        throw new CashManagementError("That portfolio is unavailable.", "PORTFOLIO_UNAVAILABLE");
      }
      const payoutFirmName = destination === "PLAYER" && portfolio.ownerType === "BUSINESS"
        ? portfolio.businessAccount?.minecraftFirmName?.trim() ?? ""
        : "";
      if (destination === "PLAYER" && portfolio.ownerType === "BUSINESS" && !payoutFirmName) {
        throw new CashManagementError(
          "Set an in-game firm name in Business Account settings before requesting an in-game withdrawal.",
          "BUSINESS_FIRM_REQUIRED",
        );
      }
      const withdrawal = await tx.terminalWithdrawalRequest.create({
        data: {
          userId: user.id,
          portfolioId,
          amount,
          minecraftUsername: user.minecraftUsername!,
          ...(payoutFirmName ? { payoutFirmName } : {}),
          destination,
          ...(destination === "MERIDIAN" && meridianLink
            ? {
                meridianAccountNumberEncrypted: meridianLink.accountNumberEncrypted,
                meridianAccountNumberLast4: meridianLink.last4,
                meridianRecipientName: meridianLink.recipientName,
              }
            : {}),
        },
      });
      await tx.terminalCashLedgerEntry.create({
        data: {
          portfolioId,
          cashAccountId: cashAccount.id,
          amount: amount.neg(),
          availableCashAfter: cashAccount.availableCash,
          reservedCashAfter: cashAccount.reservedCash,
          kind: "CASH_WITHDRAWAL",
          status: "PENDING",
          description: "Withdrawal request pending manual processing",
          externalReference: `withdrawal:${withdrawal.id}`,
          idempotencyKey: `withdrawal-request:${withdrawal.id}`,
          actorUserId: user.id,
          source: "customer_withdrawal_request",
        },
      });
      const auditInput: WriteAuditLogInput = {
        actorUserId: user.id,
        actorDiscordId: user.discordId,
        targetUserId: user.id,
        action: "TERMINAL_WITHDRAWAL_REQUESTED",
        entityType: "USER",
        entityId: withdrawal.id,
        description: `Requested a ${formatDollarCents(amountCents)} withdrawal from ${portfolio.name}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          requestId: withdrawal.id,
          portfolioId,
          portfolioName: portfolio.name,
          amount: formatDollarCents(amountCents),
          amountCents,
          currency: "FLORIN",
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
      return { request: withdrawal, portfolioName: portfolio.name, auditInput, auditMetadata };
    });
    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
    const { postWithdrawalQueueMessage } = await import("@/server/discord-withdrawal-queue.service");
    const queueMessage = await postWithdrawalQueueMessage({
      requestId: result.request.id,
      discordId: user.discordId,
      discordUsername: user.discordUsername,
      minecraftUsername: result.request.minecraftUsername,
      payoutFirmName: result.request.payoutFirmName,
      destination,
      meridianAccountNumberLast4: result.request.meridianAccountNumberLast4,
      portfolioName: result.portfolioName,
      amount: formatDollarCents(amountCents),
      createdAt: result.request.createdAt.toISOString(),
    });
    if (queueMessage) {
      try {
        await prisma.terminalWithdrawalRequest.updateMany({
          where: {
            id: result.request.id,
            userId: user.id,
            status: "PENDING",
            payoutStage: "READY",
          },
          data: {
            payoutChannelId: queueMessage.channelId,
            payoutMessageId: queueMessage.messageId,
          },
        });
      } catch (error) {
        console.warn("[withdrawals] Could not save the Discord queue message reference.", {
          requestId: result.request.id,
          error,
        });
      }
    }
    return {
      id: result.request.id,
      amountCents,
      minecraftUsername: result.request.minecraftUsername,
      payoutFirmName: result.request.payoutFirmName,
      destination,
      meridianLast4: result.request.meridianAccountNumberLast4,
      status: result.request.status,
      createdAt: result.request.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof CashManagementError) throw error;
    throw new CashManagementError(
      "We couldn’t submit that withdrawal request. Please try again or contact support.",
      "WITHDRAWAL_REQUEST_FAILED",
    );
  }
}

export async function cancelManualWithdrawalRequest(
  user: RobinhoodUser,
  input: { requestId: string },
): Promise<{ requestId: string; status: "CANCELLED"; queueMessageUpdated: boolean }> {
  requireDatabase();
  const requestId = input.requestId.trim();
  if (!requestId) {
    throw new CashManagementError("That withdrawal request is unavailable.", "WITHDRAWAL_NOT_FOUND");
  }

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.terminalWithdrawalRequest.findFirst({
      where: { id: requestId, userId: user.id },
      select: {
        id: true,
        portfolioId: true,
        amount: true,
        status: true,
        payoutStage: true,
        payoutChannelId: true,
        payoutMessageId: true,
        portfolio: { select: { name: true } },
      },
    });
    if (!request || request.status !== "PENDING") {
      throw new CashManagementError("That withdrawal request is no longer pending.", "WITHDRAWAL_NOT_FOUND");
    }
    if (request.payoutStage !== "READY") {
      throw new CashManagementError(
        "This withdrawal has started processing and can no longer be cancelled.",
        "WITHDRAWAL_ALREADY_PROCESSING",
      );
    }

    const completedAt = new Date();
    const cancelled = await tx.terminalWithdrawalRequest.updateMany({
      where: {
        id: request.id,
        userId: user.id,
        status: "PENDING",
        payoutStage: "READY",
      },
      data: { status: "CANCELLED", completedAt },
    });
    if (cancelled.count !== 1) {
      throw new CashManagementError(
        "This withdrawal has started processing and can no longer be cancelled.",
        "WITHDRAWAL_ALREADY_PROCESSING",
      );
    }

    const cashAccountBefore = await tx.terminalPortfolioCashAccount.findUnique({
      where: { portfolioId: request.portfolioId },
      select: { id: true },
    });
    if (!cashAccountBefore) {
      throw new CashManagementError(
        "The reserved cash could not be verified. Contact support.",
        "WITHDRAWAL_RESERVE_INCONSISTENT",
      );
    }
    const released = await tx.terminalPortfolioCashAccount.updateMany({
      where: { portfolioId: request.portfolioId, reservedCash: { gte: request.amount } },
      data: {
        availableCash: { increment: request.amount },
        reservedCash: { decrement: request.amount },
        version: { increment: 1 },
      },
    });
    if (released.count !== 1) {
      throw new CashManagementError(
        "The reserved cash could not be released. Contact support.",
        "WITHDRAWAL_RESERVE_INCONSISTENT",
      );
    }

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
    if (pendingEntry.count !== 1) {
      throw new CashManagementError(
        "The withdrawal ledger could not be reconciled. Contact support.",
        "WITHDRAWAL_LEDGER_INCONSISTENT",
      );
    }

    const amountCents = Number(request.amount.mul(100).toFixed(0));
    const ledgerActionId = `withdrawal-resolution:${request.id}:cancelled`;
    const description = "Withdrawal request cancelled by user; reserved cash released";
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: request.portfolioId,
        cashAccountId: cashAccount.id,
        amount: request.amount,
        availableCashAfter: cashAccount.availableCash,
        reservedCashAfter: cashAccount.reservedCash,
        kind: "RELEASE_RESERVE",
        status: "POSTED",
        description,
        externalReference: ledgerActionId,
        idempotencyKey: ledgerActionId,
        actorUserId: user.id,
        source: "customer_withdrawal_cancelled",
      },
    });
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId: request.portfolioId,
        kind: "ADJUSTMENT",
        occurredAt: completedAt,
        amount: request.amount,
        description,
        cashAfter: cashAccount.availableCash.add(cashAccount.reservedCash),
      },
    });

    const auditInput: WriteAuditLogInput = {
      actorUserId: user.id,
      actorDiscordId: user.discordId,
      targetUserId: user.id,
      action: "TERMINAL_WITHDRAWAL_CANCELLED",
      entityType: "USER",
      entityId: request.id,
      description: `Cancelled a ${formatDollarCents(amountCents)} withdrawal request from ${request.portfolio.name}`,
      metadata: {
        source: "CUSTOMER_APP",
        severity: "action",
        outcome: "SUCCEEDED",
        requestId: request.id,
        portfolioId: request.portfolioId,
        portfolioName: request.portfolio.name,
        amount: formatDollarCents(amountCents),
        amountCents,
        currency: "FLORIN",
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
    return {
      requestId: request.id,
      amountCents,
      channelId: request.payoutChannelId,
      messageId: request.payoutMessageId,
      auditInput,
      auditMetadata,
    };
  });

  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata).catch((error) => {
    console.warn("[withdrawals] Cancellation audit notification could not be delivered.", {
      requestId: result.requestId,
      error,
    });
  });

  let queueMessageUpdated = false;
  if (result.channelId && result.messageId) {
    const { markWithdrawalQueueMessageResolved } = await import("@/server/discord-withdrawal-queue.service");
    queueMessageUpdated = await markWithdrawalQueueMessageResolved({
      channelId: result.channelId,
      messageId: result.messageId,
      requestId: result.requestId,
      action: "cancelled",
      discordUsername: user.discordUsername,
      amount: formatDollarCents(result.amountCents),
    });
  }

  return { requestId: result.requestId, status: "CANCELLED", queueMessageUpdated };
}

export async function transferCashBetweenPortfolios(
  user: RobinhoodUser,
  input: { fromPortfolioId: string; toPortfolioId: string; amount: string },
) {
  if (isPaperTradingEnabled()) {
    const { transferPaperCashBetweenPortfolios } = await import("@/server/terminal-paper-trading.service");
    return transferPaperCashBetweenPortfolios(user, input);
  }
  requireDatabase();
  await assertCashMutationAllowed(user.id, "transfer");
  const amountCents = parseDollarCents(input.amount);
  if (!amountCents) {
    throw new CashManagementError("Enter a valid amount of at least $0.01.", "INVALID_AMOUNT");
  }
  if (input.fromPortfolioId === input.toPortfolioId) {
    throw new CashManagementError("Choose two different portfolios.", "SAME_PORTFOLIO");
  }

  const amount = centsDecimal(amountCents);
  const transferId = crypto.randomUUID();
  try {
    const result = await prisma.$transaction(async (tx) => {
      await assertCashMutationAllowed(user.id, "transfer", tx);
      const portfolios = await tx.terminalPortfolio.findMany({
        where: {
          id: { in: [input.fromPortfolioId, input.toPortfolioId] },
          ownerUserId: user.id,
          status: "ACTIVE",
          OR: [
            { ownerType: "PERSONAL", businessAccountId: null },
            {
              ownerType: "BUSINESS",
              businessAccount: { is: { ownerUserId: user.id } },
            },
          ],
        },
        include: {
          businessAccount: { select: { legalName: true, ownerUserId: true } },
        },
      });
      if (portfolios.length !== 2) {
        throw new CashManagementError(
          "Choose two active portfolios that belong to your account.",
          "PORTFOLIO_ACCESS_DENIED",
        );
      }

      const fromPortfolio = portfolios.find((portfolio) => portfolio.id === input.fromPortfolioId);
      const toPortfolio = portfolios.find((portfolio) => portfolio.id === input.toPortfolioId);
      if (!fromPortfolio || !toPortfolio) {
        throw new CashManagementError(
          "Choose two active portfolios that belong to your account.",
          "PORTFOLIO_ACCESS_DENIED",
        );
      }
      const displayPortfolio = (portfolio: NonNullable<typeof fromPortfolio>) =>
        portfolio.ownerType === "BUSINESS"
          ? `${portfolio.name} · ${portfolio.businessAccount?.legalName ?? "Business"}`
          : `${portfolio.name} · Personal`;
      const fromPortfolioLabel = displayPortfolio(fromPortfolio);
      const toPortfolioLabel = displayPortfolio(toPortfolio);

      const [fromAccount, toAccount] = await Promise.all([
        tx.terminalPortfolioCashAccount.upsert({
          where: { portfolioId: fromPortfolio.id },
          create: { portfolioId: fromPortfolio.id, availableCash: 0, reservedCash: 0 },
          update: {},
        }),
        tx.terminalPortfolioCashAccount.upsert({
          where: { portfolioId: toPortfolio.id },
          create: { portfolioId: toPortfolio.id, availableCash: 0, reservedCash: 0 },
          update: {},
        }),
      ]);

      const debited = await tx.terminalPortfolioCashAccount.updateMany({
        where: { portfolioId: fromPortfolio.id, availableCash: { gte: amount } },
        data: { availableCash: { decrement: amount }, version: { increment: 1 } },
      });
      if (debited.count !== 1) {
        throw new CashManagementError(
          "That amount is greater than the available cash in the source portfolio.",
          "INSUFFICIENT_CASH",
        );
      }

      const credited = await tx.terminalPortfolioCashAccount.updateMany({
        where: { portfolioId: toPortfolio.id },
        data: { availableCash: { increment: amount }, version: { increment: 1 } },
      });
      if (credited.count !== 1) {
        throw new CashManagementError("The destination portfolio is unavailable.", "PORTFOLIO_UNAVAILABLE");
      }

      const [fromBalance, toBalance] = await Promise.all([
        tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: fromAccount.id } }),
        tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: toAccount.id } }),
      ]);
      const reference = `portfolio-transfer:${transferId}`;
      const ledgerEntries = [
        {
          portfolioId: fromPortfolio.id,
          cashAccountId: fromBalance.id,
          amount: amount.neg(),
          availableCashAfter: fromBalance.availableCash,
          reservedCashAfter: fromBalance.reservedCash,
          description: `Cash transfer to ${toPortfolioLabel}`,
          idempotencyKey: `${reference}:out`,
        },
        {
          portfolioId: toPortfolio.id,
          cashAccountId: toBalance.id,
          amount,
          availableCashAfter: toBalance.availableCash,
          reservedCashAfter: toBalance.reservedCash,
          description: `Cash transfer from ${fromPortfolioLabel}`,
          idempotencyKey: `${reference}:in`,
        },
      ];

      for (const entry of ledgerEntries) {
        await tx.terminalCashLedgerEntry.create({
          data: {
            ...entry,
            kind: "ADJUSTMENT",
            status: "POSTED",
            externalReference: reference,
            actorUserId: user.id,
            source: "customer_portfolio_transfer",
          },
        });
      }

      await tx.terminalPortfolioActivity.createMany({
        data: [
          {
            portfolioId: fromPortfolio.id,
            kind: "ADJUSTMENT",
            occurredAt: new Date(),
            amount: amount.neg(),
            description: `Cash transfer to ${toPortfolioLabel}`,
            cashAfter: fromBalance.availableCash.add(fromBalance.reservedCash),
          },
          {
            portfolioId: toPortfolio.id,
            kind: "ADJUSTMENT",
            occurredAt: new Date(),
            amount,
            description: `Cash transfer from ${fromPortfolioLabel}`,
            cashAfter: toBalance.availableCash.add(toBalance.reservedCash),
          },
        ],
      });

      const auditInput: WriteAuditLogInput = {
        actorUserId: user.id,
        actorDiscordId: user.discordId,
        targetUserId: user.id,
        action: "TERMINAL_CASH_TRANSFERRED",
        entityType: "USER",
        entityId: transferId,
        description: `Transferred ${formatDollarCents(amountCents)} from ${fromPortfolioLabel} to ${toPortfolioLabel}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          transferId,
          fromPortfolioId: fromPortfolio.id,
          fromPortfolioName: fromPortfolioLabel,
          toPortfolioId: toPortfolio.id,
          toPortfolioName: toPortfolioLabel,
          amount: formatDollarCents(amountCents),
          amountCents,
          currency: "FLORIN",
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);

      return {
        transfer: {
          id: transferId,
          amountCents,
          fromPortfolioId: fromPortfolio.id,
          fromPortfolioName: fromPortfolioLabel,
          toPortfolioId: toPortfolio.id,
          toPortfolioName: toPortfolioLabel,
        },
        auditInput,
        auditMetadata,
      };
    });

    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
    return result.transfer;
  } catch (error) {
    if (error instanceof CashManagementError) throw error;
    throw new CashManagementError(
      "We couldn’t transfer that cash. Please try again.",
      "CASH_TRANSFER_FAILED",
    );
  }
}

export async function adjustPortfolioCashFromDiscord(input: {
  action: "add" | "remove";
  actorDiscordId: string;
  guildId: string | undefined;
  interactionId: string;
  targetUserId: string;
  portfolioId: string;
  amount: string | number;
  reason: string;
}): Promise<{
  action: "add" | "remove";
  targetUserId: string;
  targetDiscordId: string;
  targetDiscordUsername: string;
  portfolioId: string;
  portfolioName: string;
  amountCents: number;
  availableCashCents: number;
  reservedCashCents: number;
  idempotentReplay: boolean;
}> {
  requireDatabase();
  const actorDiscordId = input.actorDiscordId.trim();
  const targetUserId = input.targetUserId.trim();
  const portfolioId = input.portfolioId.trim();
  const reason = input.reason.trim();
  if (!(await getRmaDiscordBotPermission(actorDiscordId, input.guildId))) throw new Error("FORBIDDEN");
  if (!/^\d{16,22}$/.test(input.interactionId)) {
    throw new CashManagementError("The Discord request could not be verified.", "INVALID_INTERACTION");
  }
  if (!targetUserId || !portfolioId) {
    throw new CashManagementError("Choose an RMA account and one of its active portfolios.", "INVALID_TARGET");
  }
  if (!reason || reason.length > 300) {
    throw new CashManagementError("Enter a reason up to 300 characters.", "INVALID_REASON");
  }
  const amountCents = parseDollarCents(input.amount);
  if (!amountCents) {
    throw new CashManagementError("Enter an amount from $0.01 to $99,999,999.99.", "INVALID_AMOUNT");
  }

  const amount = centsDecimal(amountCents);
  const signedAmount = input.action === "add" ? amount : amount.neg();
  const idempotencyKey = `discord-money-adjustment:${input.interactionId}`;
  const result = await prisma.$transaction(async (tx) => {
    const [target, actor] = await Promise.all([
      tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, discordId: true, discordUsername: true },
      }),
      tx.user.findUnique({
        where: { discordId: actorDiscordId },
        select: { id: true },
      }),
    ]);
    if (!target) throw new CashManagementError("I couldn’t find that RMA account.", "USER_NOT_FOUND");

    const portfolio = await tx.terminalPortfolio.findFirst({
      where: {
        id: portfolioId,
        ownerType: "PERSONAL",
        ownerUserId: target.id,
        status: "ACTIVE",
      },
      select: { id: true, name: true },
    });
    if (!portfolio) {
      throw new CashManagementError(
        "That active portfolio does not belong to the selected RMA account.",
        "PORTFOLIO_NOT_FOUND",
      );
    }

    const existing = await tx.terminalCashLedgerEntry.findFirst({
      where: { portfolioId, idempotencyKey },
      select: {
        id: true,
        amount: true,
        availableCashAfter: true,
        reservedCashAfter: true,
        source: true,
      },
    });
    if (existing) {
      if (existing.source !== "discord_staff_adjustment" || existing.amount.toFixed(2) !== signedAmount.toFixed(2)) {
        throw new CashManagementError(
          "That Discord request ID was already used for a different cash change.",
          "IDEMPOTENCY_CONFLICT",
        );
      }
      return {
        action: input.action,
        targetUserId: target.id,
        targetDiscordId: target.discordId,
        targetDiscordUsername: target.discordUsername,
        portfolioId: portfolio.id,
        portfolioName: portfolio.name,
        amountCents,
        availableCashCents: Number(existing.availableCashAfter.mul(100).toFixed(0)),
        reservedCashCents: Number(existing.reservedCashAfter.mul(100).toFixed(0)),
        idempotentReplay: true,
        auditInput: null,
        auditMetadata: null,
      };
    }

    const cashAccount = await tx.terminalPortfolioCashAccount.upsert({
      where: { portfolioId },
      create: { portfolioId, availableCash: 0, reservedCash: 0 },
      update: {},
    });
    const changed = await tx.terminalPortfolioCashAccount.updateMany({
      where: {
        portfolioId,
        ...(input.action === "remove" ? { availableCash: { gte: amount } } : {}),
      },
      data: {
        availableCash:
          input.action === "add" ? { increment: amount } : { decrement: amount },
        version: { increment: 1 },
      },
    });
    if (changed.count !== 1) {
      if (input.action === "remove") {
        throw new CashManagementError(
          "The portfolio does not have enough available cash for that removal. Reserved cash is not available.",
          "INSUFFICIENT_CASH",
        );
      }
      throw new CashManagementError("The portfolio cash account is unavailable.", "PORTFOLIO_UNAVAILABLE");
    }

    const updatedCash = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({
      where: { id: cashAccount.id },
    });
    const description = input.action === "add" ? "Cash added by RMA staff" : "Cash removed by RMA staff";
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId,
        cashAccountId: updatedCash.id,
        amount: signedAmount,
        availableCashAfter: updatedCash.availableCash,
        reservedCashAfter: updatedCash.reservedCash,
        kind: "ADJUSTMENT",
        status: "POSTED",
        description,
        externalReference: idempotencyKey,
        idempotencyKey,
        actorUserId: actor?.id ?? null,
        source: "discord_staff_adjustment",
      },
    });
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId,
        kind: "ADJUSTMENT",
        occurredAt: new Date(),
        amount: signedAmount,
        description,
        cashAfter: updatedCash.availableCash.add(updatedCash.reservedCash),
      },
    });

    const auditInput: WriteAuditLogInput = {
      actorUserId: actor?.id,
      actorDiscordId,
      targetUserId: target.id,
      action: input.action === "add" ? "DISCORD_BOT_MONEY_ADDED" : "DISCORD_BOT_MONEY_REMOVED",
      entityType: "USER",
      entityId: portfolio.id,
      description: input.action === "add" ? "Added cash to an RMA portfolio" : "Removed cash from an RMA portfolio",
      metadata: {
        source: "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        interactionId: input.interactionId,
        reason,
        portfolioId: portfolio.id,
        portfolioName: portfolio.name,
        amount: formatDollarCents(amountCents),
        amountCents,
        currency: "FLORIN",
        previousAvailableCash: formatDollarCents(
          Number(cashAccount.availableCash.mul(100).toFixed(0)),
        ),
        newAvailableCash: formatDollarCents(
          Number(updatedCash.availableCash.mul(100).toFixed(0)),
        ),
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
    return {
      action: input.action,
      targetUserId: target.id,
      targetDiscordId: target.discordId,
      targetDiscordUsername: target.discordUsername,
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      amountCents,
      availableCashCents: Number(updatedCash.availableCash.mul(100).toFixed(0)),
      reservedCashCents: Number(updatedCash.reservedCash.mul(100).toFixed(0)),
      idempotentReplay: false,
      auditInput,
      auditMetadata,
    };
  });

  if (result.auditInput && result.auditMetadata) {
    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
  }
  return {
    action: result.action,
    targetUserId: result.targetUserId,
    targetDiscordId: result.targetDiscordId,
    targetDiscordUsername: result.targetDiscordUsername,
    portfolioId: result.portfolioId,
    portfolioName: result.portfolioName,
    amountCents: result.amountCents,
    availableCashCents: result.availableCashCents,
    reservedCashCents: result.reservedCashCents,
    idempotentReplay: result.idempotentReplay,
  };
}

async function creditCashAccount(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    portfolioId: string;
    amountCents: number;
    posting: TreasuryTransaction;
    treasuryAccountId: bigint;
    sourceType: "DEPOSIT" | "MINECRAFT_VERIFICATION";
    sourceId: string;
    minecraftUsername: string;
  },
) {
  const amount = centsDecimal(input.amountCents);
  const cashAccount = await tx.terminalPortfolioCashAccount.upsert({
    where: { portfolioId: input.portfolioId },
    create: { portfolioId: input.portfolioId, availableCash: amount, reservedCash: 0 },
    update: { availableCash: { increment: amount }, version: { increment: 1 } },
  });
  const postingId = BigInt(input.posting.postingId);
  const transactionId = BigInt(input.posting.txnId);

  await tx.terminalTreasuryPosting.create({
    data: {
      treasuryAccountId: input.treasuryAccountId,
      postingId,
      transactionId,
      userId: input.userId,
      portfolioId: input.portfolioId,
      amount,
      initiatorUuid: input.posting.initiatorUuid!,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      settledAt: new Date(input.posting.settledAt),
    },
  });

  await tx.terminalCashLedgerEntry.create({
    data: {
      portfolioId: input.portfolioId,
      cashAccountId: cashAccount.id,
      amount,
      availableCashAfter: cashAccount.availableCash,
      reservedCashAfter: cashAccount.reservedCash,
      kind: "CASH_DEPOSIT",
      status: "POSTED",
      description: `Deposit from Minecraft account ${input.minecraftUsername}`,
      externalReference: `treasury:${input.treasuryAccountId}:${postingId}`,
      idempotencyKey: `treasury:${input.treasuryAccountId}:${postingId}`,
      actorUserId: input.userId,
      source: "democracycraft_business_treasury",
    },
  });

  await tx.terminalPortfolioActivity.create({
    data: {
      portfolioId: input.portfolioId,
      kind: "CASH_DEPOSIT",
      occurredAt: new Date(input.posting.settledAt),
      amount,
      description: "Cash deposit",
      cashAfter: cashAccount.availableCash.add(cashAccount.reservedCash),
    },
  });
}

type DepositTransferAdvanceResult = "credited" | "failed" | "reconciliation" | "pending" | "none";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function transferIdempotencyKey(
  flow: { treasuryAccountId: bigint; postingId: bigint },
  stage: "business-player" | "personal-firm",
): string {
  return `rma-deposit-${flow.treasuryAccountId}-${flow.postingId}-${stage}`;
}

async function createDepositTransferFlow(
  tx: Prisma.TransactionClient,
  input: {
    treasuryAccountId: bigint;
    posting: TreasuryTransaction;
    userId: string;
    portfolioId: string;
    amountCents: number;
    sourceType: "DEPOSIT" | "MINECRAFT_VERIFICATION";
    sourceId: string;
    minecraftUsername: string;
  },
) {
  return tx.terminalDepositTransfer.create({
    data: {
      treasuryAccountId: input.treasuryAccountId,
      postingId: BigInt(input.posting.postingId),
      transactionId: BigInt(input.posting.txnId),
      userId: input.userId,
      portfolioId: input.portfolioId,
      amount: centsDecimal(input.amountCents),
      amountCents: input.amountCents,
      initiatorUuid: input.posting.initiatorUuid!,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      minecraftUsername: input.minecraftUsername,
      settledAt: new Date(input.posting.settledAt),
    },
  });
}

async function processTreasuryTransaction(
  accountId: bigint,
  posting: TreasuryTransaction,
): Promise<"credited" | "queued" | "verification" | "ignored" | "duplicate"> {
  const paperTrading = isPaperTradingEnabled();
  const amountCents = transactionCents(posting.amount);
  const initiatorUuid = posting.initiatorUuid;
  const settledAt = new Date(posting.settledAt);
  if (
    !amountCents ||
    !initiatorUuid ||
    !Number.isFinite(settledAt.getTime()) ||
    !/^\d+$/.test(posting.postingId) ||
    !/^\d+$/.test(posting.txnId)
  ) {
    return "ignored";
  }

  const accountKey = {
    treasuryAccountId_postingId: {
      treasuryAccountId: accountId,
      postingId: BigInt(posting.postingId),
    },
  };
  const [creditedPosting, existingFlow] = await Promise.all([
    prisma.terminalTreasuryPosting.findUnique({ where: accountKey, select: { id: true } }),
    prisma.terminalDepositTransfer.findUnique({ where: accountKey, select: { id: true } }),
  ]);
  if (creditedPosting || existingFlow) return "duplicate";

  const linkedUser = await prisma.user.findUnique({
    where: { minecraftUuid: initiatorUuid },
    select: {
      id: true,
      discordId: true,
      discordUsername: true,
      minecraftUuid: true,
      minecraftUsername: true,
      minecraftVerifiedAt: true,
    },
  });

  if (linkedUser?.minecraftVerifiedAt && linkedUser.minecraftUsername) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const currentFlow = await tx.terminalDepositTransfer.findUnique({
          where: accountKey,
          select: { id: true },
        });
        if (currentFlow) return null;

        const instruction = await tx.terminalDepositInstruction.findFirst({
          where: {
            userId: linkedUser.id,
            status: "PENDING",
            amountCents,
            createdAt: { lte: settledAt },
            ...(paperTrading ? { routingMode: "RMA_FIRM_ONLY" } : {}),
          },
          orderBy: { createdAt: "asc" },
        });
        if (paperTrading && (!instruction || instruction.portfolioId !== null)) {
          return { ignored: true as const };
        }
        if (instruction) {
          const directToRma = instruction.routingMode !== "TSE_ROUTED";
          const routing = await tx.terminalDepositInstruction.updateMany({
            where: {
              id: instruction.id,
              userId: linkedUser.id,
              status: "PENDING",
              activeUserId: linkedUser.id,
            },
            data: directToRma
              ? { status: "CREDITED", activeUserId: null, creditedAt: settledAt }
              : { status: "ROUTING" },
          });
          if (routing.count !== 1) return null;

          if (directToRma) {
            const portfolio = instruction.portfolioId
              ? await tx.terminalPortfolio.findFirst({
                  where: { id: instruction.portfolioId, status: "ACTIVE" },
                  select: { id: true, name: true },
                })
              : null;
            if (portfolio) {
              await creditCashAccount(tx, {
                userId: linkedUser.id,
                portfolioId: portfolio.id,
                amountCents,
                posting,
                treasuryAccountId: accountId,
                sourceType: "DEPOSIT",
                sourceId: instruction.id,
                minecraftUsername: linkedUser.minecraftUsername!,
              });
            } else {
              await tx.terminalTreasuryPosting.create({
                data: {
                  treasuryAccountId: accountId,
                  postingId: BigInt(posting.postingId),
                  transactionId: BigInt(posting.txnId),
                  userId: linkedUser.id,
                  portfolioId: null,
                  amount: centsDecimal(amountCents),
                  initiatorUuid,
                  sourceType: "DEPOSIT",
                  sourceId: instruction.id,
                  settledAt,
                },
              });
            }

            const portfolioWasSelected = instruction.routingMode === "RMA_PORTFOLIO";
            const auditInput: WriteAuditLogInput = {
              targetUserId: linkedUser.id,
              action: "TERMINAL_ADMIN_DEPOSIT_RECEIVED",
              entityType: "USER",
              entityId: instruction.id,
              description: portfolio
                ? `Credited ${formatDollarCents(amountCents)} to ${portfolio.name} from ${linkedUser.minecraftUsername} without routing it to TSE`
                : `Recorded ${formatDollarCents(amountCents)} in the RMA firm without crediting a portfolio`,
              metadata: {
                source: "CRON",
                severity: "action",
                outcome: "SUCCEEDED",
                depositInstructionId: instruction.id,
                routingMode: instruction.routingMode,
                createdByDiscordId: instruction.createdByDiscordId,
                reason: instruction.reason,
                treasuryAccountId: accountId.toString(),
                postingId: posting.postingId,
                transactionId: posting.txnId,
                portfolioId: portfolio?.id ?? null,
                portfolioName: portfolio?.name ?? null,
                amount: formatDollarCents(amountCents),
                amountCents,
                currency: "FLORIN",
                ...(portfolioWasSelected && !portfolio
                  ? { allocationNote: "The selected portfolio was unavailable; the receipt was recorded without portfolio credit." }
                  : {}),
              },
            };
            const { writeAuditLogInTransaction } = await import("@/server/audit.service");
            const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
            return { auditInput, auditMetadata, directlyCredited: true };
          }
        }

        let portfolioId = instruction?.portfolioId;
        if (!portfolioId) {
          const terminalSettings = await tx.userTerminalSettings.findUnique({
            where: { userId: linkedUser.id },
            select: {
              activeBusinessAccountId: true,
              defaultDepositPortfolioId: true,
            },
          });
          const activeBusinessAccount = terminalSettings?.activeBusinessAccountId
            ? await tx.terminalBusinessAccount.findFirst({
                where: {
                  id: terminalSettings.activeBusinessAccountId,
                  ownerUserId: linkedUser.id,
                },
                select: { id: true, defaultDepositPortfolioId: true },
              })
            : null;
          const portfolioScope = activeBusinessAccount
            ? {
                ownerUserId: linkedUser.id,
                ownerType: "BUSINESS" as const,
                businessAccountId: activeBusinessAccount.id,
                status: "ACTIVE" as const,
              }
            : {
                ownerUserId: linkedUser.id,
                ownerType: "PERSONAL" as const,
                businessAccountId: null,
                status: "ACTIVE" as const,
              };
          const configuredDefaultId = activeBusinessAccount
            ? activeBusinessAccount.defaultDepositPortfolioId
            : terminalSettings?.defaultDepositPortfolioId ?? null;
          const configuredDefault = configuredDefaultId
            ? await tx.terminalPortfolio.findFirst({
                where: { ...portfolioScope, id: configuredDefaultId },
                select: { id: true },
              })
            : null;
          const depositPortfolio = configuredDefault ?? await tx.terminalPortfolio.findFirst({
            where: portfolioScope,
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { id: true },
          });
          if (!depositPortfolio) return null;
          portfolioId = depositPortfolio.id;
        }

        const flowSourceId = instruction?.id ?? `treasury:${accountId}:${posting.postingId}`;
        const flow = await createDepositTransferFlow(tx, {
          treasuryAccountId: accountId,
          posting,
          userId: linkedUser.id,
          portfolioId,
          amountCents,
          sourceType: "DEPOSIT",
          sourceId: flowSourceId,
          minecraftUsername: linkedUser.minecraftUsername!,
        });
        const portfolio = await tx.terminalPortfolio.findUniqueOrThrow({
          where: { id: portfolioId },
          select: { name: true },
        });
        const auditInput: WriteAuditLogInput = {
          targetUserId: linkedUser.id,
          action: "TERMINAL_DEPOSIT_DETECTED",
          entityType: "USER",
          entityId: flow.id,
          description: `Detected ${formatDollarCents(amountCents)} deposit from ${linkedUser.minecraftUsername}; routing it to TSE for ${portfolio.name}`,
          metadata: {
            source: "CRON",
            severity: "action",
            outcome: "SUCCEEDED",
            depositInstructionId: instruction?.id ?? null,
            treasuryAccountId: accountId.toString(),
            postingId: posting.postingId,
            transactionId: posting.txnId,
            portfolioId,
            portfolioName: portfolio.name,
            amount: formatDollarCents(amountCents),
            amountCents,
            currency: "FLORIN",
          },
        };
        const { writeAuditLogInTransaction } = await import("@/server/audit.service");
        const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
        return { auditInput, auditMetadata, directlyCredited: false };
      });
      if (!result) return "duplicate";
      if ("ignored" in result) return "ignored";
      const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
      await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
      return result.directlyCredited ? "credited" : "queued";
    } catch (error) {
      if (isUniqueConstraintError(error)) return "duplicate";
      throw error;
    }
  }

  if (paperTrading) return "ignored";
  if (linkedUser?.minecraftUuid) return "ignored";

  const challenge = await prisma.minecraftVerificationChallenge.findFirst({
    where: {
      minecraftUuid: initiatorUuid,
      amountCents,
      status: "PENDING",
      createdAt: { lte: settledAt },
      expiresAt: { gte: settledAt },
      user: { minecraftVerifiedAt: null, minecraftUuid: null },
    },
    orderBy: { createdAt: "asc" },
  });
  if (!challenge) return "ignored";

  try {
    const result = await prisma.$transaction(async (tx) => {
      const currentFlow = await tx.terminalDepositTransfer.findUnique({
        where: accountKey,
        select: { id: true },
      });
      if (currentFlow) return null;

      const linked = await tx.user.updateMany({
        where: { id: challenge.userId, minecraftVerifiedAt: null, minecraftUuid: null },
        data: {
          minecraftUsername: challenge.minecraftUsername,
          minecraftUuid: initiatorUuid,
          minecraftVerifiedAt: settledAt,
        },
      });
      if (linked.count !== 1) {
        throw new CashManagementError("Minecraft account already linked.", "ALREADY_LINKED");
      }

      const verified = await tx.minecraftVerificationChallenge.updateMany({
        where: { id: challenge.id, status: "PENDING", activeAmountCents: amountCents },
        data: {
          status: "VERIFIED",
          activeAmountCents: null,
          verifiedAt: settledAt,
          treasuryPostingId: BigInt(posting.postingId),
        },
      });
      if (verified.count !== 1) {
        throw new CashManagementError("Verification challenge already handled.", "ALREADY_HANDLED");
      }

      await tx.minecraftVerificationChallenge.updateMany({
        where: { userId: challenge.userId, id: { not: challenge.id }, status: "PENDING" },
        data: { status: "EXPIRED", activeAmountCents: null },
      });

      const flow = await createDepositTransferFlow(tx, {
        treasuryAccountId: accountId,
        posting,
        userId: challenge.userId,
        portfolioId: challenge.portfolioId,
        amountCents,
        sourceType: "MINECRAFT_VERIFICATION",
        sourceId: challenge.id,
        minecraftUsername: challenge.minecraftUsername,
      });
      const linkedRmaUser = await tx.user.findUniqueOrThrow({
        where: { id: challenge.userId },
        select: { discordId: true, discordUsername: true },
      });
      const auditInput: WriteAuditLogInput = {
        targetUserId: challenge.userId,
        action: "TERMINAL_MINECRAFT_ACCOUNT_LINKED",
        entityType: "USER",
        entityId: challenge.id,
        description: `Linked Minecraft account ${challenge.minecraftUsername} for ${linkedRmaUser.discordUsername} (Discord ID ${linkedRmaUser.discordId})`,
        metadata: {
          source: "CRON",
          severity: "action",
          outcome: "SUCCEEDED",
          challengeId: challenge.id,
          minecraftUsername: challenge.minecraftUsername,
          treasuryPostingId: posting.postingId,
        },
      };
      const detectedAuditInput: WriteAuditLogInput = {
        targetUserId: challenge.userId,
        action: "TERMINAL_DEPOSIT_DETECTED",
        entityType: "USER",
        entityId: flow.id,
        description: `Detected ${formatDollarCents(amountCents)} verification payment from ${challenge.minecraftUsername}; routing it to TSE custody`,
        metadata: {
          source: "CRON",
          severity: "action",
          outcome: "SUCCEEDED",
          challengeId: challenge.id,
          treasuryAccountId: accountId.toString(),
          postingId: posting.postingId,
          transactionId: posting.txnId,
          amount: formatDollarCents(amountCents),
          amountCents,
          currency: "FLORIN",
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const linkedMetadata = await writeAuditLogInTransaction(tx, auditInput);
      const detectedMetadata = await writeAuditLogInTransaction(tx, detectedAuditInput);
      return { auditInput, linkedMetadata, detectedAuditInput, detectedMetadata };
    });
    if (!result) return "duplicate";
    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.linkedMetadata);
    await notifyAuditLogAfterCommit(result.detectedAuditInput, result.detectedMetadata);
    return "verification";
  } catch (error) {
    if (
      error instanceof CashManagementError &&
      (error.code === "ALREADY_LINKED" || error.code === "ALREADY_HANDLED")
    ) return "duplicate";
    if (isUniqueConstraintError(error)) return "duplicate";
    throw error;
  }
}

async function markTransferFailure(
  flowId: string,
  status: "BUSINESS_TRANSFER_IN_FLIGHT" | "PERSONAL_TRANSFER_IN_FLIGHT",
  stage: "business_transfer" | "personal_transfer",
  error: unknown,
): Promise<"failed" | "reconciliation"> {
  const definiteRejection =
    error instanceof TreasuryRoutingApiError && error.kind === "rejected";
  const nextStatus = definiteRejection ? "FAILED" : "RECONCILIATION";
  await prisma.terminalDepositTransfer.updateMany({
    where: { id: flowId, status },
    data: {
      status: nextStatus,
      failureCode: `${stage}_${definiteRejection ? "rejected" : "unknown"}`,
    },
  });
  return definiteRejection ? "failed" : "reconciliation";
}

async function finalizeDepositTransfer(
  flowId: string,
  tseBalance: { accountId: string; cashCents: number },
): Promise<boolean> {
  const result = await prisma.$transaction(async (tx) => {
    const flow = await tx.terminalDepositTransfer.findUnique({ where: { id: flowId } });
    if (!flow) return null;
    const recoverableBalanceWait =
      flow.status === "RECONCILIATION" &&
      flow.failureCode === "tse_balance_not_confirmed" &&
      flow.personalTransferTxnId !== null &&
      flow.personalTransferredAt !== null;
    if (flow.status !== "PENDING_TSE_CONFIRMATION" && !recoverableBalanceWait) return null;
    if (!flow.personalTransferTxnId || !flow.personalTransferredAt) return null;
    if (flow.tseAccountId?.toLowerCase() !== tseBalance.accountId.toLowerCase()) {
      await tx.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: flow.status },
        data: { status: "RECONCILIATION", failureCode: "tse_account_changed" },
      });
      return null;
    }

    let creditPortfolioId = flow.portfolioId;
    if (flow.sourceType === "MINECRAFT_VERIFICATION") {
      const personalPortfolio = await tx.terminalPortfolio.findFirst({
        where: {
          ownerUserId: flow.userId,
          ownerType: "PERSONAL",
          status: "ACTIVE",
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      if (!personalPortfolio) {
        await tx.terminalDepositTransfer.updateMany({
          where: { id: flow.id, status: flow.status },
          data: { status: "RECONCILIATION", failureCode: "personal_portfolio_not_found" },
        });
        return null;
      }
      creditPortfolioId = personalPortfolio.id;
    }

    const creditedAt = new Date();
    const finalBalance = centsDecimal(tseBalance.cashCents);
    const claimed = await tx.terminalDepositTransfer.updateMany({
      where: { id: flow.id, status: flow.status },
      data: {
        status: "CREDITED",
        portfolioId: creditPortfolioId,
        tseAccountId: flow.tseAccountId ?? tseBalance.accountId,
        tseBalanceAfter: finalBalance,
        lastTseCheckedAt: creditedAt,
        creditedAt,
        failureCode: null,
      },
    });
    if (claimed.count !== 1) return null;

    if (flow.sourceType === "DEPOSIT" && !flow.sourceId.startsWith("treasury:")) {
      await tx.terminalDepositInstruction.updateMany({
        where: { id: flow.sourceId, userId: flow.userId, status: "ROUTING" },
        data: { status: "CREDITED", activeUserId: null, creditedAt },
      });
    }

    const posting: TreasuryTransaction = {
      postingId: flow.postingId.toString(),
      txnId: flow.transactionId.toString(),
      amount: formatDollarCents(flow.amountCents),
      memo: null,
      message: null,
      settledAt: flow.settledAt.toISOString(),
      initiatorUuid: flow.initiatorUuid,
    };
    await creditCashAccount(tx, {
      userId: flow.userId,
      portfolioId: creditPortfolioId,
      amountCents: flow.amountCents,
      posting,
      treasuryAccountId: flow.treasuryAccountId,
      sourceType: flow.sourceType,
      sourceId: flow.sourceId,
      minecraftUsername: flow.minecraftUsername,
    });

    const [user, portfolio] = await Promise.all([
      tx.user.findUniqueOrThrow({
        where: { id: flow.userId },
        select: { discordId: true, discordUsername: true },
      }),
      tx.terminalPortfolio.findUniqueOrThrow({
        where: { id: creditPortfolioId },
        select: { name: true },
      }),
    ]);
    const auditInput: WriteAuditLogInput = {
      targetUserId: flow.userId,
      action: "TERMINAL_DEPOSIT_CREDITED",
      entityType: "USER",
      entityId: flow.sourceId,
      description: `Credited ${formatDollarCents(flow.amountCents)} to ${portfolio.name} after confirming the TSE custody balance for ${user.discordUsername} (Discord ID ${user.discordId})`,
      metadata: {
        source: "CRON",
        severity: "action",
        outcome: "SUCCEEDED",
        depositTransferId: flow.id,
        depositInstructionId: flow.sourceType === "DEPOSIT" ? flow.sourceId : null,
        treasuryAccountId: flow.treasuryAccountId.toString(),
        postingId: flow.postingId.toString(),
        transactionId: flow.transactionId.toString(),
        businessTransferTransactionId: flow.businessTransferTxnId?.toString() ?? null,
        personalTransferTransactionId: flow.personalTransferTxnId?.toString() ?? null,
        tseAccountId: flow.tseAccountId ?? tseBalance.accountId,
        tseCashBalanceBefore: flow.tseBalanceBefore?.toFixed(2) ?? null,
        tseCashBalanceAfter: finalBalance.toFixed(2),
        tseBalanceIncreaseObserved: true,
        portfolioId: creditPortfolioId,
        portfolioName: portfolio.name,
        amount: formatDollarCents(flow.amountCents),
        amountCents: flow.amountCents,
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

async function advanceDepositTransfer(flowId: string): Promise<DepositTransferAdvanceResult> {
  for (let step = 0; step < 3; step += 1) {
    const flow = await prisma.terminalDepositTransfer.findUnique({ where: { id: flowId } });
    if (!flow) return "none";
    if (flow.status === "CREDITED") return "credited";
    if (flow.status === "FAILED") return "failed";
    const recoverableBalanceWait =
      flow.status === "RECONCILIATION" &&
      flow.failureCode === "tse_balance_not_confirmed" &&
      flow.personalTransferTxnId !== null &&
      flow.personalTransferredAt !== null;
    if (flow.status === "RECONCILIATION" && !recoverableBalanceWait) return "reconciliation";
    if (
      flow.status === "BUSINESS_TRANSFER_IN_FLIGHT" ||
      flow.status === "PERSONAL_TRANSFER_IN_FLIGHT"
    ) return "pending";

    if (flow.status === "PENDING_BUSINESS_TRANSFER") {
      const attemptedAt = new Date();
      const claimed = await prisma.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: "PENDING_BUSINESS_TRANSFER" },
        data: { status: "BUSINESS_TRANSFER_IN_FLIGHT", businessAttemptedAt: attemptedAt },
      });
      if (claimed.count !== 1) return "pending";

      let result;
      try {
        const businessAccountId = await resolveRmaTreasuryAccountId();
        const custodianName =
          process.env.ROBINHOOD_TREASURY_CUSTODIAN_PLAYER_NAME?.trim() || "prv8";
        result = await transferBusinessFundsToPlayer({
          fromAccountId: businessAccountId,
          toPlayerName: custodianName,
          amount: formatDollarCents(flow.amountCents),
          idempotencyKey: transferIdempotencyKey(flow, "business-player"),
        });
      } catch (error) {
        return markTransferFailure(flow.id, "BUSINESS_TRANSFER_IN_FLIGHT", "business_transfer", error);
      }

      await prisma.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: "BUSINESS_TRANSFER_IN_FLIGHT" },
        data: {
          status: "PENDING_PERSONAL_TRANSFER",
          businessTransferTxnId: BigInt(result.transactionId),
          businessTransferredAt: new Date(result.settledAt),
        },
      });
      continue;
    }

    if (flow.status === "PENDING_PERSONAL_TRANSFER") {
      let baseline: Awaited<ReturnType<typeof fetchTseCustodyCashBalance>>;
      try {
        baseline = await fetchTseCustodyCashBalance();
      } catch {
        return "pending";
      }

      const attemptedAt = new Date();
      const claimed = await prisma.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: "PENDING_PERSONAL_TRANSFER" },
        data: {
          status: "PERSONAL_TRANSFER_IN_FLIGHT",
          personalAttemptedAt: attemptedAt,
          tseAccountId: baseline.accountId,
          tseBalanceBefore: centsDecimal(baseline.cashCents),
          tseBalanceAfter: null,
          lastTseCheckedAt: attemptedAt,
        },
      });
      if (claimed.count !== 1) return "pending";

      let result;
      try {
        const firmName = process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim();
        if (!firmName) {
          throw new TreasuryRoutingApiError("The TSE firm is not configured.", "unavailable");
        }
        result = await transferPersonalFundsToFirm({
          toFirm: firmName,
          amount: formatDollarCents(flow.amountCents),
          idempotencyKey: transferIdempotencyKey(flow, "personal-firm"),
        });
      } catch (error) {
        return markTransferFailure(flow.id, "PERSONAL_TRANSFER_IN_FLIGHT", "personal_transfer", error);
      }

      await prisma.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: "PERSONAL_TRANSFER_IN_FLIGHT" },
        data: {
          status: "PENDING_TSE_CONFIRMATION",
          personalTransferTxnId: BigInt(result.transactionId),
          personalTransferredAt: new Date(result.settledAt),
        },
      });
      continue;
    }

    if (flow.status === "PENDING_TSE_CONFIRMATION" || recoverableBalanceWait) {
      const personalTransferredAt = flow.personalTransferredAt;
      if (!flow.personalTransferTxnId || !personalTransferredAt) {
        await prisma.terminalDepositTransfer.updateMany({
          where: { id: flow.id, status: flow.status },
          data: { status: "RECONCILIATION", failureCode: "personal_transfer_confirmation_missing" },
        });
        return "reconciliation";
      }
      let tseBalance: Awaited<ReturnType<typeof fetchTseCustodyCashBalance>>;
      try {
        tseBalance = await fetchTseCustodyCashBalance();
      } catch {
        return recoverableBalanceWait ? "reconciliation" : "pending";
      }
      if (flow.tseAccountId?.toLowerCase() !== tseBalance.accountId.toLowerCase()) {
        await prisma.terminalDepositTransfer.updateMany({
          where: { id: flow.id, status: flow.status },
          data: { status: "RECONCILIATION", failureCode: "tse_account_changed" },
        });
        return "reconciliation";
      }

      const tseBalanceBefore = flow.tseBalanceBefore;
      if (tseBalanceBefore == null) {
        await prisma.terminalDepositTransfer.updateMany({
          where: { id: flow.id, status: flow.status },
          data: { status: "RECONCILIATION", failureCode: "tse_baseline_missing" },
        });
        return "reconciliation";
      }
      const beforeCents = Number(tseBalanceBefore.mul(100).toFixed(0));

      const sameBaselineTransfers = await prisma.terminalDepositTransfer.findMany({
        where: {
          tseAccountId: tseBalance.accountId,
          tseBalanceBefore,
          status: { in: ["PENDING_TSE_CONFIRMATION", "RECONCILIATION"] },
          personalTransferTxnId: { not: null },
          personalTransferredAt: { not: null },
        },
        select: { amountCents: true },
      });
      const expectedBalanceCents =
        beforeCents +
        sameBaselineTransfers.reduce((total, transfer) => total + transfer.amountCents, 0);
      const checkedAt = new Date();
      if (tseBalance.cashCents >= expectedBalanceCents) {
        return (await finalizeDepositTransfer(flow.id, tseBalance)) ? "credited" : "pending";
      }

      if (checkedAt.getTime() - personalTransferredAt.getTime() >= TSE_CONFIRMATION_TIMEOUT_MS) {
        await prisma.terminalDepositTransfer.updateMany({
          where: { id: flow.id, status: flow.status },
          data: {
            status: "RECONCILIATION",
            tseBalanceAfter: centsDecimal(tseBalance.cashCents),
            lastTseCheckedAt: checkedAt,
            failureCode: "tse_balance_not_confirmed",
          },
        });
        return "reconciliation";
      }

      await prisma.terminalDepositTransfer.updateMany({
        where: { id: flow.id, status: flow.status },
        data: {
          tseBalanceAfter: centsDecimal(tseBalance.cashCents),
          lastTseCheckedAt: checkedAt,
        },
      });
      return recoverableBalanceWait ? "reconciliation" : "pending";
    }
  }

  return "pending";
}

async function processOnePendingDepositTransfer(): Promise<DepositTransferAdvanceResult> {
  const activeMeridianTransfer = await prisma.terminalMeridianDeposit.findFirst({
    where: {
      status: {
        in: ["TREASURY_TRANSFER_IN_FLIGHT", "PENDING_TSE_CONFIRMATION"],
      },
    },
    select: { id: true },
  });
  if (activeMeridianTransfer) return "pending";

  const staleCutoff = new Date(Date.now() - TRANSFER_ATTEMPT_STALE_MS);
  const staleFlow = await prisma.terminalDepositTransfer.findFirst({
    where: {
      status: { in: ["BUSINESS_TRANSFER_IN_FLIGHT", "PERSONAL_TRANSFER_IN_FLIGHT"] },
      updatedAt: { lt: staleCutoff },
    },
    orderBy: { updatedAt: "asc" },
    select: { id: true, status: true },
  });
  if (staleFlow) {
    const changed = await prisma.terminalDepositTransfer.updateMany({
      where: { id: staleFlow.id, status: staleFlow.status },
      data: { status: "RECONCILIATION", failureCode: "transfer_outcome_unknown_after_interruption" },
    });
    if (changed.count === 1) return "reconciliation";
  }

  const pendingTransfer = await prisma.terminalDepositTransfer.findFirst({
    where: {
      status: { in: ["PENDING_BUSINESS_TRANSFER", "PENDING_PERSONAL_TRANSFER"] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const flow =
    pendingTransfer ??
    (await prisma.terminalDepositTransfer.findFirst({
      where: {
        OR: [
          { status: "PENDING_TSE_CONFIRMATION" },
          {
            status: "RECONCILIATION",
            failureCode: "tse_balance_not_confirmed",
            personalTransferTxnId: { not: null },
            personalTransferredAt: { not: null },
          },
        ],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    }));
  return flow ? advanceDepositTransfer(flow.id) : "none";
}

async function processOnePendingDepositTransferWithLock(
  treasuryAccountId: bigint,
): Promise<DepositTransferAdvanceResult> {
  const now = new Date();
  const lockToken = crypto.randomUUID();
  const claimed = await prisma.terminalTreasuryPollingCursor.updateMany({
    where: {
      treasuryAccountId,
      OR: [{ transferLockUntil: null }, { transferLockUntil: { lt: now } }],
    },
    data: {
      transferLockToken: lockToken,
      transferLockUntil: new Date(now.getTime() + TRANSFER_ROUTING_LOCK_MS),
    },
  });
  if (claimed.count !== 1) return "pending";

  try {
    return await processOnePendingDepositTransfer();
  } finally {
    await prisma.terminalTreasuryPollingCursor.updateMany({
      where: { treasuryAccountId, transferLockToken: lockToken },
      data: { transferLockToken: null, transferLockUntil: null },
    });
  }
}

export async function pollTreasuryDeposits() {
  const paperTrading = isPaperTradingEnabled();
  if (paperTrading && !isDatabaseConfigured()) {
    return { ok: true, status: "paper_trading_enabled" as const };
  }
  requireDatabase();
  const pendingRmaOnlyInstruction = await prisma.terminalDepositInstruction.count({
    where: {
      status: "PENDING",
      routingMode: {
        in: paperTrading
          ? ["RMA_FIRM_ONLY"]
          : ["RMA_PORTFOLIO", "RMA_FIRM_ONLY"],
      },
    },
  });
  if (paperTrading && pendingRmaOnlyInstruction === 0) {
    return { ok: true, status: "paper_trading_enabled" as const };
  }
  if (!isTreasuryBusinessApiConfigured()) {
    return { ok: false, status: "not_configured" as const };
  }
  const pendingTransferCount = paperTrading
    ? 0
    : await prisma.terminalDepositTransfer.count({
        where: {
          status: {
            in: [
              "PENDING_BUSINESS_TRANSFER",
              "PENDING_PERSONAL_TRANSFER",
              "PENDING_TSE_CONFIRMATION",
            ],
          },
        },
      });
  const hasPendingRmaOnlyInstruction = pendingRmaOnlyInstruction > 0;
  const tseRoutingConfigured =
    isTreasuryDepositRoutingConfigured() &&
    isTseCustodyApiConfigured() &&
    Boolean(process.env.ROBINHOOD_TREASURY_TSE_FIRM_NAME?.trim());
  const shouldCheckTseReadiness =
    !paperTrading &&
    tseRoutingConfigured &&
    (!hasPendingRmaOnlyInstruction || pendingTransferCount > 0);

  let routingReady: DepositRoutingReady | null = null;
  let treasuryAccountId: bigint;
  if (shouldCheckTseReadiness) {
    try {
      routingReady = await assertDepositRoutingReady();
      treasuryAccountId = routingReady.businessAccountId;
    } catch {
      if (!hasPendingRmaOnlyInstruction) {
        return { ok: false, status: "routing_unavailable" as const };
      }
      try {
        treasuryAccountId = await resolveRmaTreasuryAccountId();
      } catch {
        return { ok: false, status: "treasury_unavailable" as const };
      }
    }
  } else if (hasPendingRmaOnlyInstruction) {
    try {
      treasuryAccountId = await resolveRmaTreasuryAccountId();
    } catch {
      return { ok: false, status: "treasury_unavailable" as const };
    }
  } else {
    return { ok: false, status: "not_configured" as const };
  }

  const cursorRow = await prisma.terminalTreasuryPollingCursor.upsert({
    where: { treasuryAccountId },
    create: { treasuryAccountId, cursor: 0n },
    update: {},
  });
  let cursor = cursorRow.cursor;
  let pages = 0;
  let scanned = 0;
  let queued = 0;
  let directCredited = 0;
  let verified = 0;
  let ignored = 0;
  let duplicates = 0;

  while (pages < FEED_PAGE_LIMIT) {
    const feed = await fetchTreasuryTransactionFeed(treasuryAccountId, cursor);
    for (const posting of feed.items) {
      const result = await processTreasuryTransaction(treasuryAccountId, posting);
      scanned += 1;
      if (result === "queued") queued += 1;
      else if (result === "credited") directCredited += 1;
      else if (result === "verification") {
        queued += 1;
        verified += 1;
      } else if (result === "duplicate") duplicates += 1;
      else ignored += 1;
    }

    const nextCursor = BigInt(feed.nextCursor);
    if (nextCursor > cursor) {
      await prisma.terminalTreasuryPollingCursor.updateMany({
        where: { treasuryAccountId, cursor: { lt: nextCursor } },
        data: { cursor: nextCursor },
      });
    }
    pages += 1;
    if (!feed.hasMore || nextCursor === cursor) break;
    cursor = nextCursor;
  }

  const transferResult = routingReady
    ? await processOnePendingDepositTransferWithLock(treasuryAccountId)
    : "pending";
  return {
    ok: true,
    accountId: treasuryAccountId.toString(),
    pages,
    scanned,
    queued,
    credited: directCredited + (transferResult === "credited" ? 1 : 0),
    directCredited,
    verified,
    ignored,
    duplicates,
    failed: transferResult === "failed" ? 1 : 0,
    reconciliation: transferResult === "reconciliation" ? 1 : 0,
    transferStatus: transferResult,
  };
}
