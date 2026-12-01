import type { RobinhoodUser } from "@/lib/auth/types";
import { personalPortfolioCapabilities } from "@/lib/terminal/portfolio-auth";
import type {
  TerminalAccountSwitcherContext,
  TerminalBusinessAccountSummary,
  TerminalBusinessTypeCode,
  TerminalPortfolioSummary,
} from "@/lib/terminal/types";
import { serializeMoney } from "@/lib/terminal/terminal-decimal";

export type TerminalPortfolioRecord = {
  id: string;
  portfolioNumber: string;
  name: string;
  ownerType: "personal" | "business";
  ownerUserId: string | null;
  businessAccountId: string | null;
  ownerLabel: string;
  createdByUserId: string;
  status: "active" | "archived";
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export class TerminalPersistenceUnavailableError extends Error {
  readonly code = "terminal_persistence_unavailable" as const;
  constructor(message = "Terminal database is unavailable") {
    super(message);
    this.name = "TerminalPersistenceUnavailableError";
  }
}

export class TerminalPortfolioAccessError extends Error {
  readonly code = "terminal_portfolio_access_denied" as const;
  constructor(message = "Portfolio not found or access denied") {
    super(message);
    this.name = "TerminalPortfolioAccessError";
  }
}

async function requirePrisma() {
  const { isDatabaseConfigured, prisma } = await import("@/server/db");
  if (!isDatabaseConfigured()) {
    throw new TerminalPersistenceUnavailableError();
  }
  return prisma;
}

function mapDbError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    ((error as { code?: string }).code === "P2021" ||
      (error as { code?: string }).code === "P2010" ||
      (error as { code?: string }).code === "P2022")
  ) {
    throw new TerminalPersistenceUnavailableError("Terminal tables are not migrated yet");
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/terminalportfolio|does not exist|relation .* does not exist/i.test(message)) {
    throw new TerminalPersistenceUnavailableError("Terminal tables are not migrated yet");
  }
  throw error;
}

function toSummary(
  record: TerminalPortfolioRecord,
  user: RobinhoodUser,
  values?: {
    totalValue?: number | null;
    dayChange?: number | null;
    dayChangePercent?: number | null;
    cashBalance?: number | null;
    buyingPower?: number | null;
    valuationAvailable?: boolean;
  },
): TerminalPortfolioSummary {
  const capabilities = personalPortfolioCapabilities();

  return {
    id: record.id,
    portfolioNumber: record.portfolioNumber,
    name: record.name,
    ownerType: record.ownerType,
    ownerUserId: record.ownerUserId,
    ownerLabel: record.ownerLabel,
    status: record.status,
    isDefault: record.isDefault,
    totalValue: values?.totalValue ?? values?.cashBalance ?? null,
    dayChange: values?.dayChange ?? null,
    dayChangePercent: values?.dayChangePercent ?? null,
    valuationAvailable: values?.valuationAvailable ?? false,
    cashBalance: values?.cashBalance ?? null,
    buyingPower: values?.buyingPower ?? values?.cashBalance ?? null,
    capabilities,
  };
}

function userCanAccessRecord(user: RobinhoodUser, record: TerminalPortfolioRecord): boolean {
  return record.status === "active" && record.ownerUserId === user.id;
}

function rowToRecord(row: {
  id: string;
  portfolioNumber: string;
  name: string;
  ownerType: "PERSONAL" | "BUSINESS";
  ownerUserId: string | null;
  businessAccountId: string | null;
  businessAccount: { id: string; legalName: string; ownerUserId: string } | null;
  createdByUserId: string;
  status: "ACTIVE" | "ARCHIVED";
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}): TerminalPortfolioRecord {
  if (
    row.ownerType === "BUSINESS" &&
    (!row.businessAccount ||
      row.businessAccount.id !== row.businessAccountId ||
      row.businessAccount.ownerUserId !== row.ownerUserId)
  ) {
    throw new TerminalPortfolioAccessError();
  }
  return {
    id: row.id,
    portfolioNumber: row.portfolioNumber,
    name: row.name,
    ownerType: row.ownerType === "BUSINESS" ? "business" : "personal",
    ownerUserId: row.ownerUserId,
    businessAccountId: row.businessAccountId,
    ownerLabel: row.ownerType === "BUSINESS" ? row.businessAccount!.legalName : "Personal",
    createdByUserId: row.createdByUserId,
    status: row.status === "ACTIVE" ? "active" : "archived",
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function listFromDb(user: RobinhoodUser): Promise<TerminalPortfolioRecord[]> {
  const prisma = await requirePrisma();
  try {
    const businessAccountId = await getActiveTerminalBusinessAccountId(user);
    const rows = await prisma.terminalPortfolio.findMany({
      where: businessAccountId
        ? {
            status: "ACTIVE",
            ownerType: "BUSINESS",
            ownerUserId: user.id,
            businessAccountId,
          }
        : { status: "ACTIVE", ownerType: "PERSONAL", ownerUserId: user.id },
      include: {
        businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    return rows.map((row) => rowToRecord(row));
  } catch (error) {
    mapDbError(error);
  }
}

async function getActiveTerminalBusinessAccountId(user: RobinhoodUser): Promise<string | null> {
  const prisma = await requirePrisma();
  try {
    const settings = await prisma.userTerminalSettings.findUnique({
      where: { userId: user.id },
      select: { activeBusinessAccountId: true },
    });
    if (!settings?.activeBusinessAccountId) return null;

    const ownedAccount = await prisma.terminalBusinessAccount.findFirst({
      where: { id: settings.activeBusinessAccountId, ownerUserId: user.id },
      select: { id: true },
    });
    return ownedAccount?.id ?? null;
  } catch (error) {
    mapDbError(error);
  }
}

export async function getTerminalPortfolioOwnerScope(user: RobinhoodUser): Promise<{
  ownerType: "PERSONAL" | "BUSINESS";
  businessAccountId: string | null;
}> {
  const businessAccountId = await getActiveTerminalBusinessAccountId(user);
  return businessAccountId
    ? { ownerType: "BUSINESS", businessAccountId }
    : { ownerType: "PERSONAL", businessAccountId: null };
}

function mapBusinessAccount(row: {
  id: string;
  legalName: string;
  description: string;
  createdAt: Date;
}): TerminalBusinessAccountSummary {
  return {
    id: row.id,
    legalName: row.legalName,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getTerminalAccountSwitcherContext(
  user: RobinhoodUser,
): Promise<TerminalAccountSwitcherContext> {
  const prisma = await requirePrisma();
  try {
    const [accounts, activeBusinessAccountId] = await Promise.all([
      prisma.terminalBusinessAccount.findMany({
        where: { ownerUserId: user.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, legalName: true, description: true, createdAt: true },
      }),
      getActiveTerminalBusinessAccountId(user),
    ]);
    return {
      activeBusinessAccountId,
      businessAccounts: accounts.map(mapBusinessAccount),
    };
  } catch (error) {
    mapDbError(error);
  }
}

export async function getTerminalDepositPreferenceSettings(
  user: RobinhoodUser,
  businessAccountId: string | null,
): Promise<{
  accountId: string;
  accountName: string;
  accountType: "Personal" | "Business";
  portfolios: Array<{ id: string; name: string }>;
  defaultDepositPortfolioId: string | null;
  meridianAccountNumberLast4: string | null;
  meridianRecipientName: string | null;
  minecraftFirmName: string | null;
  autoAddPurchasedStocksToWatchlist: boolean;
}> {
  const prisma = await requirePrisma();
  try {
    if (businessAccountId) {
      const account = await prisma.terminalBusinessAccount.findFirst({
        where: { id: businessAccountId, ownerUserId: user.id },
        select: {
          id: true,
          legalName: true,
          minecraftFirmName: true,
          defaultDepositPortfolioId: true,
          meridianAccountNumberLast4: true,
          meridianRecipientName: true,
          autoAddPurchasedStocksToWatchlist: true,
          portfolios: {
            where: { status: "ACTIVE" },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { id: true, name: true },
          },
        },
      });
      if (account) {
        return {
          accountId: account.id,
          accountName: account.legalName,
          accountType: "Business",
          portfolios: account.portfolios,
          defaultDepositPortfolioId: account.portfolios.some(
            (portfolio) => portfolio.id === account.defaultDepositPortfolioId,
          )
            ? account.defaultDepositPortfolioId
            : null,
          meridianAccountNumberLast4: account.meridianAccountNumberLast4,
          meridianRecipientName: account.meridianRecipientName,
          minecraftFirmName: account.minecraftFirmName,
          autoAddPurchasedStocksToWatchlist: account.autoAddPurchasedStocksToWatchlist,
        };
      }
    }

    const [settings, portfolios] = await Promise.all([
      prisma.userTerminalSettings.findUnique({
        where: { userId: user.id },
        select: {
          defaultDepositPortfolioId: true,
          meridianAccountNumberLast4: true,
          meridianRecipientName: true,
          autoAddPurchasedStocksToWatchlist: true,
        },
      }),
      prisma.terminalPortfolio.findMany({
        where: {
          ownerUserId: user.id,
          ownerType: "PERSONAL",
          businessAccountId: null,
          status: "ACTIVE",
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, name: true },
      }),
    ]);
    return {
      accountId: "personal",
      accountName: user.minecraftUsername ?? user.discordUsername,
      accountType: "Personal",
      portfolios,
      defaultDepositPortfolioId: portfolios.some(
        (portfolio) => portfolio.id === settings?.defaultDepositPortfolioId,
      )
        ? settings?.defaultDepositPortfolioId ?? null
        : null,
      meridianAccountNumberLast4: settings?.meridianAccountNumberLast4 ?? null,
      meridianRecipientName: settings?.meridianRecipientName ?? null,
      minecraftFirmName: null,
      autoAddPurchasedStocksToWatchlist: settings?.autoAddPurchasedStocksToWatchlist ?? true,
    };
  } catch (error) {
    mapDbError(error);
  }
}

export async function setTerminalBusinessFirmName(
  user: RobinhoodUser,
  firmNameInput: string,
  businessAccountId: string | null,
): Promise<void> {
  const firmName = firmNameInput.trim();
  if (!businessAccountId) {
    throw new TerminalPortfolioAccessError("Select a Business Account to set its in-game firm name.");
  }
  if (!firmName) throw new Error("In-game firm name is required.");
  if (/\s/.test(firmName)) throw new Error("In-game firm name cannot contain spaces.");
  if (firmName.length > 120) throw new Error("In-game firm name must be 120 characters or fewer.");

  const prisma = await requirePrisma();
  try {
    const updated = await prisma.terminalBusinessAccount.updateMany({
      where: { id: businessAccountId, ownerUserId: user.id },
      data: { minecraftFirmName: firmName },
    });
    if (updated.count !== 1) {
      throw new TerminalPortfolioAccessError("Business account not found or access denied.");
    }
  } catch (error) {
    if (error instanceof TerminalPortfolioAccessError) throw error;
    mapDbError(error);
  }
}

export async function setTerminalAutoAddPurchasedStocksToWatchlist(
  user: RobinhoodUser,
  enabled: boolean,
  businessAccountId: string | null,
): Promise<void> {
  const prisma = await requirePrisma();
  try {
    if (businessAccountId) {
      const updated = await prisma.terminalBusinessAccount.updateMany({
        where: { id: businessAccountId, ownerUserId: user.id },
        data: { autoAddPurchasedStocksToWatchlist: enabled },
      });
      if (updated.count !== 1) {
        throw new TerminalPortfolioAccessError("Business account not found or access denied");
      }
      return;
    }

    await prisma.userTerminalSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id, autoAddPurchasedStocksToWatchlist: enabled },
      update: { autoAddPurchasedStocksToWatchlist: enabled },
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function setTerminalDepositPreference(
  user: RobinhoodUser,
  portfolioId: string | null,
  businessAccountId: string | null,
): Promise<void> {
  const prisma = await requirePrisma();
  try {
    if (portfolioId !== null) {
      const portfolio = await prisma.terminalPortfolio.findFirst({
        where: businessAccountId
          ? {
              id: portfolioId,
              ownerUserId: user.id,
              ownerType: "BUSINESS",
              businessAccountId,
              status: "ACTIVE",
            }
          : {
              id: portfolioId,
              ownerUserId: user.id,
              ownerType: "PERSONAL",
              businessAccountId: null,
              status: "ACTIVE",
            },
        select: { id: true },
      });
      if (!portfolio) throw new TerminalPortfolioAccessError("Select an active portfolio in this account.");
    }

    if (businessAccountId) {
      const updated = await prisma.terminalBusinessAccount.updateMany({
        where: { id: businessAccountId, ownerUserId: user.id },
        data: { defaultDepositPortfolioId: portfolioId },
      });
      if (updated.count !== 1) throw new TerminalPortfolioAccessError("Business account not found or access denied");
    } else {
      await prisma.userTerminalSettings.upsert({
        where: { userId: user.id },
        create: { userId: user.id, defaultDepositPortfolioId: portfolioId },
        update: { defaultDepositPortfolioId: portfolioId },
      });
    }
  } catch (error) {
    if (error instanceof TerminalPortfolioAccessError) throw error;
    mapDbError(error);
  }
}

export async function setActiveTerminalBusinessAccount(
  user: RobinhoodUser,
  businessAccountId: string | null,
): Promise<TerminalAccountSwitcherContext> {
  const prisma = await requirePrisma();
  if (businessAccountId !== null) {
    const account = await prisma.terminalBusinessAccount.findFirst({
      where: { id: businessAccountId, ownerUserId: user.id },
      select: { id: true },
    });
    if (!account) throw new TerminalPortfolioAccessError("Business account not found or access denied");
  }

  try {
    await prisma.userTerminalSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id, activeBusinessAccountId: businessAccountId },
      update: { activeBusinessAccountId: businessAccountId },
    });
    return getTerminalAccountSwitcherContext(user);
  } catch (error) {
    mapDbError(error);
  }
}

export async function createTerminalBusinessAccount(
  user: RobinhoodUser,
  input: {
    legalName: string;
    minecraftFirmName: string;
    businessType: TerminalBusinessTypeCode;
    companyDocketUrl?: string;
    description: string;
    authorizationConfirmed: boolean;
  },
): Promise<TerminalBusinessAccountSummary> {
  const legalName = input.legalName.trim();
  const minecraftFirmName = input.minecraftFirmName.trim();
  const description = input.description.trim();
  const businessType = input.businessType;
  const companyDocketUrl = input.companyDocketUrl?.trim() ?? "";
  const requiresCompanyDocket = businessType === "LLC" || businessType === "CORPORATION";
  if (input.authorizationConfirmed !== true) {
    throw new Error("Confirm that you are authorized to open and operate this business account.");
  }
  if (!legalName) throw new Error("Legal business name is required.");
  if (legalName.length > 160) throw new Error("Legal business name must be 160 characters or fewer.");
  if (!minecraftFirmName) throw new Error("In-game firm name is required.");
  if (/\s/.test(minecraftFirmName)) throw new Error("In-game firm name cannot contain spaces.");
  if (minecraftFirmName.length > 120) throw new Error("In-game firm name must be 120 characters or fewer.");
  if (!["LLC", "CORPORATION", "SOLE_PROPRIETORSHIP"].includes(businessType)) {
    throw new Error("Select a business type.");
  }
  if (requiresCompanyDocket && !companyDocketUrl) {
    throw new Error("A company docket link is required for LLCs and corporations.");
  }
  if (requiresCompanyDocket) {
    let parsedDocketUrl: URL;
    try {
      parsedDocketUrl = new URL(companyDocketUrl);
    } catch {
      throw new Error("Enter a valid company docket link.");
    }
    if (
      parsedDocketUrl.protocol !== "https:" ||
      parsedDocketUrl.hostname !== "www.democracycraft.net" ||
      !parsedDocketUrl.pathname.startsWith("/threads/") ||
      parsedDocketUrl.pathname.length <= "/threads/".length ||
      parsedDocketUrl.username ||
      parsedDocketUrl.password
    ) {
      throw new Error("Company docket links must start with https://www.democracycraft.net/threads/.");
    }
  }
  if (companyDocketUrl.length > 2_048) throw new Error("Company docket links must be 2,048 characters or fewer.");
  if (!description) throw new Error("Business description is required.");
  if (description.length > 1_000) throw new Error("Business description must be 1,000 characters or fewer.");

  const authorizationConfirmedAt = new Date();
  const authorizationStatement = `I am authorized to open and operate this account for ${legalName}.`;
  const prisma = await requirePrisma();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const account = await tx.terminalBusinessAccount.create({
        data: {
          ownerUserId: user.id,
          legalName,
          minecraftFirmName,
          businessType,
          companyDocketUrl: requiresCompanyDocket ? companyDocketUrl : null,
          authorizationConfirmedAt,
          description,
        },
      });
      const portfolio = await tx.terminalPortfolio.create({
        data: {
          name: `${legalName}'s Portfolio`,
          ownerType: "BUSINESS",
          ownerUserId: user.id,
          businessAccountId: account.id,
          createdByUserId: user.id,
          isDefault: true,
          status: "ACTIVE",
          cashAccount: { create: { availableCash: 0, reservedCash: 0 } },
        },
      });
      await tx.userTerminalSettings.upsert({
        where: { userId: user.id },
        create: { userId: user.id, activeBusinessAccountId: account.id },
        update: { activeBusinessAccountId: account.id },
      });
      const auditInput = {
        actorUserId: user.id,
        actorDiscordId: user.discordId,
        targetUserId: user.id,
        action: "TERMINAL_BUSINESS_ACCOUNT_CREATED",
        entityType: "USER" as const,
        entityId: account.id,
        description: `Opened business account ${account.legalName}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          businessAccountId: account.id,
          legalBusinessName: account.legalName,
          minecraftFirmName: account.minecraftFirmName,
          businessType: account.businessType,
          authorizationStatement,
          authorizationConfirmedAt: authorizationConfirmedAt.toISOString(),
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const metadata = await writeAuditLogInTransaction(tx, auditInput);
      const portfolioAuditInput = {
        actorUserId: user.id,
        actorDiscordId: user.discordId,
        targetUserId: user.id,
        action: "TERMINAL_PORTFOLIO_CREATED",
        entityType: "USER" as const,
        entityId: portfolio.id,
        description: `Created portfolio ${portfolio.name} for ${account.legalName}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          portfolioId: portfolio.id,
          portfolioName: portfolio.name,
          ownerType: "BUSINESS",
          businessAccountId: account.id,
        },
      };
      const portfolioMetadata = await writeAuditLogInTransaction(tx, portfolioAuditInput);
      return { account, auditInput, metadata, portfolioAuditInput, portfolioMetadata };
    });

    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await Promise.all([
      notifyAuditLogAfterCommit(result.auditInput, result.metadata),
      notifyAuditLogAfterCommit(result.portfolioAuditInput, result.portfolioMetadata),
    ]);
    return mapBusinessAccount(result.account);
  } catch (error) {
    mapDbError(error);
  }
}

/**
 * Ensure existing portfolios have a zero cash account (idempotent app-level backfill).
 * Does not create fabricated activity, positions, orders, or watchlists.
 */
export async function ensurePortfolioCashAccount(portfolioId: string): Promise<void> {
  const prisma = await requirePrisma();
  try {
    await prisma.terminalPortfolioCashAccount.upsert({
      where: { portfolioId },
      create: {
        portfolioId,
        availableCash: 0,
        reservedCash: 0,
      },
      update: {},
    });
  } catch (error) {
    mapDbError(error);
  }
}

/**
 * Resolve invalid personal default combinations transactionally:
 * at most one default ACTIVE personal portfolio per user — keep oldest by createdAt.
 */
export async function repairPersonalDefaultPortfolios(userId: string): Promise<void> {
  const prisma = await requirePrisma();
  try {
    await prisma.$transaction(async (tx) => {
      const personal = await tx.terminalPortfolio.findMany({
        where: { ownerType: "PERSONAL", ownerUserId: userId, status: "ACTIVE" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, isDefault: true },
      });
      if (personal.length === 0) return;
      const defaults = personal.filter((p) => p.isDefault);
      const keepId = defaults[0]?.id ?? personal[0]!.id;
      for (const row of personal) {
        const shouldDefault = row.id === keepId;
        if (row.isDefault !== shouldDefault) {
          await tx.terminalPortfolio.update({
            where: { id: row.id },
            data: { isDefault: shouldDefault },
          });
        }
      }
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function listAccessibleTerminalPortfolios(
  user: RobinhoodUser,
): Promise<TerminalPortfolioSummary[]> {
  // Intentionally does NOT auto-create portfolios — new users see an empty state.
  const records = await listFromDb(user);
  const prisma = await requirePrisma();

  const cashByPortfolio = new Map<string, number>();
  try {
    const accounts = await prisma.terminalPortfolioCashAccount.findMany({
      where: { portfolioId: { in: records.map((r) => r.id) } },
      select: { portfolioId: true, availableCash: true },
    });
    for (const account of accounts) {
      cashByPortfolio.set(account.portfolioId, serializeMoney(account.availableCash));
    }
  } catch {
    // Cash foundation table may be missing until migration is applied.
    // Portfolio metadata remains available; cash stays null/0.
  }

  return records
    .filter((r) => userCanAccessRecord(user, r))
    .map((r) =>
      toSummary(r, user, {
        cashBalance: cashByPortfolio.get(r.id) ?? 0,
        valuationAvailable: false,
        totalValue: null,
        dayChange: null,
        dayChangePercent: null,
      }),
    );
}

/** All active portfolios owned by the signed-in user, for explicit cross-account transfers. */
export async function listOwnedTerminalPortfolios(
  user: RobinhoodUser,
): Promise<TerminalPortfolioSummary[]> {
  const prisma = await requirePrisma();
  try {
    const accounts = await prisma.terminalBusinessAccount.findMany({
      where: { ownerUserId: user.id },
      select: { id: true },
    });
    const rows = await prisma.terminalPortfolio.findMany({
      where: {
        status: "ACTIVE",
        ownerUserId: user.id,
        OR: [
          { ownerType: "PERSONAL", businessAccountId: null },
          { ownerType: "BUSINESS", businessAccountId: { in: accounts.map((account) => account.id) } },
        ],
      },
      include: {
        businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
        cashAccount: { select: { availableCash: true } },
      },
      orderBy: [{ ownerType: "asc" }, { businessAccountId: "asc" }, { isDefault: "desc" }, { createdAt: "asc" }],
    });

    return rows.flatMap((row) => {
      const record = rowToRecord(row);
      if (!userCanAccessRecord(user, record)) return [];
      const cashBalance = row.cashAccount ? serializeMoney(row.cashAccount.availableCash) : 0;
      return [toSummary(record, user, { cashBalance, totalValue: null, valuationAvailable: false })];
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function getOwnedTerminalPortfolioForUser(
  user: RobinhoodUser,
  portfolioId: string,
): Promise<TerminalPortfolioSummary> {
  const portfolios = await listOwnedTerminalPortfolios(user);
  const portfolio = portfolios.find((candidate) => candidate.id === portfolioId);
  if (!portfolio) throw new TerminalPortfolioAccessError();
  return portfolio;
}

export async function resolveTerminalPortfolioId(
  user: RobinhoodUser,
  requestedId?: string | null,
): Promise<string | null> {
  const accessible = await listAccessibleTerminalPortfolios(user);
  if (accessible.length === 0) return null;

  if (requestedId) {
    const match = accessible.find((p) => p.id === requestedId);
    if (!match) throw new TerminalPortfolioAccessError();
    return match.id;
  }

  const prisma = await requirePrisma();
  try {
    const settings = await prisma.userTerminalSettings.findUnique({ where: { userId: user.id } });
    if (settings?.lastSelectedPortfolioId) {
      const recent = accessible.find((p) => p.id === settings.lastSelectedPortfolioId);
      if (recent) return recent.id;
    }
  } catch (error) {
    mapDbError(error);
  }

  const defaultPortfolio = accessible.find((p) => p.isDefault);
  if (defaultPortfolio) return defaultPortfolio.id;
  return accessible[0]?.id ?? null;
}

export async function rememberSelectedTerminalPortfolio(user: RobinhoodUser, portfolioId: string) {
  const accessible = await listAccessibleTerminalPortfolios(user);
  if (!accessible.some((p) => p.id === portfolioId)) {
    throw new TerminalPortfolioAccessError();
  }

  const prisma = await requirePrisma();
  try {
    await prisma.userTerminalSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id, lastSelectedPortfolioId: portfolioId },
      update: { lastSelectedPortfolioId: portfolioId },
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function getTerminalPortfolioForUser(
  user: RobinhoodUser,
  portfolioId: string,
): Promise<TerminalPortfolioSummary> {
  const accessible = await listAccessibleTerminalPortfolios(user);
  const match = accessible.find((p) => p.id === portfolioId);
  if (!match) throw new TerminalPortfolioAccessError();
  return match;
}

/** Includes archived portfolios the user may still view for history (not selectable). */
export async function getTerminalPortfolioRecordIncludingArchived(
  user: RobinhoodUser,
  portfolioId: string,
): Promise<TerminalPortfolioRecord | null> {
  const prisma = await requirePrisma();
  try {
    const row = await prisma.terminalPortfolio.findUnique({
      where: { id: portfolioId },
      include: {
        businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
      },
    });
    if (!row) return null;
    const record = rowToRecord(row);
    if (record.ownerUserId !== user.id) return null;
    return record;
  } catch (error) {
    mapDbError(error);
  }
}

export type CreateTerminalPortfolioInput = {
  name: string;
};

export async function createTerminalPortfolio(
  user: RobinhoodUser,
  input: CreateTerminalPortfolioInput,
): Promise<TerminalPortfolioSummary> {
  const name = input.name.trim();
  if (!name) throw new Error("Portfolio name is required");

  const prisma = await requirePrisma();
  const scope = await getTerminalPortfolioOwnerScope(user);
  const ownerWhere = {
    ownerType: scope.ownerType,
    ownerUserId: user.id,
    businessAccountId: scope.businessAccountId,
  } as const;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const currentCount = await tx.terminalPortfolio.count({
        where: { ...ownerWhere, status: "ACTIVE" },
      });

      const created = await tx.terminalPortfolio.create({
        data: {
          name,
          ownerType: scope.ownerType,
          ownerUserId: user.id,
          businessAccountId: scope.businessAccountId,
          createdByUserId: user.id,
          isDefault: currentCount === 0,
          status: "ACTIVE",
          cashAccount: {
            create: {
              availableCash: 0,
              reservedCash: 0,
            },
          },
        },
        include: {
          cashAccount: true,
          businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
        },
      });

      // Ensure only one default portfolio remains within the selected account.
      if (created.isDefault) {
        await tx.terminalPortfolio.updateMany({
          where: {
            ...ownerWhere,
            status: "ACTIVE",
            isDefault: true,
            NOT: { id: created.id },
          },
          data: { isDefault: false },
        });
      }

      const auditInput = {
        actorUserId: user.id,
        actorDiscordId: user.discordId,
        targetUserId: user.id,
        action: "TERMINAL_PORTFOLIO_CREATED",
        entityType: "USER" as const,
        entityId: created.id,
        description: scope.businessAccountId
          ? `Created portfolio ${created.name} for ${created.businessAccount?.legalName ?? "business account"}`
          : `Created portfolio ${created.name}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          portfolioId: created.id,
          portfolioName: created.name,
          ownerType: scope.ownerType,
          ...(scope.businessAccountId ? { businessAccountId: scope.businessAccountId } : {}),
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const metadata = await writeAuditLogInTransaction(tx, auditInput);
      return { row: created, auditInput, metadata };
    });

    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
    const row = result.row;

    return toSummary(rowToRecord(row), user,
      {
        cashBalance: 0,
        valuationAvailable: false,
        totalValue: null,
        dayChange: null,
        dayChangePercent: null,
      },
    );
  } catch (error) {
    mapDbError(error);
  }
}

export async function renameTerminalPortfolio(
  user: RobinhoodUser,
  portfolioId: string,
  name: string,
): Promise<TerminalPortfolioSummary> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Portfolio name is required");
  const current = await getTerminalPortfolioForUser(user, portfolioId);
  if (!current.capabilities.canRename) throw new Error("Not authorized to rename this portfolio");
  const prisma = await requirePrisma();
  try {
    const row = await prisma.terminalPortfolio.update({
      where: { id: portfolioId },
      data: { name: trimmed },
      include: {
        cashAccount: { select: { availableCash: true } },
        businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
      },
    });
    return toSummary(rowToRecord(row), user, {
      cashBalance: row.cashAccount ? serializeMoney(row.cashAccount.availableCash) : 0,
      valuationAvailable: false,
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function archiveTerminalPortfolio(
  user: RobinhoodUser,
  portfolioId: string,
): Promise<TerminalPortfolioSummary> {
  const current = await getTerminalPortfolioForUser(user, portfolioId);
  if (!current.capabilities.canArchive) throw new Error("Not authorized to archive this portfolio");
  const prisma = await requirePrisma();
  try {
    const row = await prisma.$transaction(async (tx) => {
      const archived = await tx.terminalPortfolio.update({
        where: { id: portfolioId },
        data: { status: "ARCHIVED", isDefault: false },
        include: {
          cashAccount: { select: { availableCash: true } },
          businessAccount: { select: { id: true, legalName: true, ownerUserId: true } },
        },
      });

      // Clear last-selected pointers so archived portfolios cannot remain selected.
      await tx.userTerminalSettings.updateMany({
        where: { lastSelectedPortfolioId: portfolioId },
        data: { lastSelectedPortfolioId: null },
      });

      // Promote the oldest active portfolio in the same account when needed.
      if (archived.ownerUserId) {
        const nextDefault = await tx.terminalPortfolio.findFirst({
          where: {
            ownerType: archived.ownerType,
            ownerUserId: archived.ownerUserId,
            businessAccountId: archived.businessAccountId,
            status: "ACTIVE",
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        if (nextDefault && !nextDefault.isDefault) {
          await tx.terminalPortfolio.update({
            where: { id: nextDefault.id },
            data: { isDefault: true },
          });
        }
      }

      return archived;
    });

    return toSummary(
      {
        ...rowToRecord(row),
        status: "archived",
        isDefault: false,
      },
      user,
      {
        cashBalance: row.cashAccount ? serializeMoney(row.cashAccount.availableCash) : 0,
        valuationAvailable: false,
      },
    );
  } catch (error) {
    mapDbError(error);
  }
}

export function assertCanTradePortfolio(user: RobinhoodUser, portfolio: TerminalPortfolioSummary) {
  if (portfolio.status !== "active") {
    throw new Error("Archived portfolios cannot be traded");
  }
  if (!portfolio.capabilities.canTrade) {
    throw new Error("Not authorized to trade this portfolio");
  }
  if (portfolio.ownerUserId !== user.id) {
    throw new Error("Portfolio not found or access denied");
  }
}
