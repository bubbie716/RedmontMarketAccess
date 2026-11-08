import type { RobinhoodUser } from "@/lib/auth/types";
import { personalPortfolioCapabilities } from "@/lib/terminal/portfolio-auth";
import type { TerminalPortfolioSummary } from "@/lib/terminal/types";
import { serializeMoney } from "@/lib/terminal/terminal-decimal";

export type TerminalPortfolioRecord = {
  id: string;
  name: string;
  ownerType: "personal";
  ownerUserId: string | null;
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
      (error as { code?: string }).code === "P2010")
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
  name: string;
  ownerType: "PERSONAL";
  ownerUserId: string | null;
  createdByUserId: string;
  status: "ACTIVE" | "ARCHIVED";
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}): TerminalPortfolioRecord {
  if (row.ownerType !== "PERSONAL") throw new TerminalPortfolioAccessError();
  return {
    id: row.id,
    name: row.name,
    ownerType: "personal",
    ownerUserId: row.ownerUserId,
    ownerLabel: "Personal",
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
    const rows = await prisma.terminalPortfolio.findMany({
      where: { status: "ACTIVE", ownerType: "PERSONAL", ownerUserId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    return rows.map((row) => rowToRecord(row));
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
    const row = await prisma.terminalPortfolio.findUnique({ where: { id: portfolioId } });
    if (!row) return null;
    if (row.ownerType !== "PERSONAL") return null;
    const record = rowToRecord(row);
    if (record.ownerType !== "personal" || record.ownerUserId !== user.id) return null;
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
  try {
    const result = await prisma.$transaction(async (tx) => {
      const personalCount = await tx.terminalPortfolio.count({
        where: { ownerType: "PERSONAL", ownerUserId: user.id, status: "ACTIVE" },
      });

      const created = await tx.terminalPortfolio.create({
        data: {
          name,
          ownerType: "PERSONAL",
          ownerUserId: user.id,
          createdByUserId: user.id,
          isDefault: personalCount === 0,
          status: "ACTIVE",
          cashAccount: {
            create: {
              availableCash: 0,
              reservedCash: 0,
            },
          },
        },
        include: { cashAccount: true },
      });

      // Ensure at most one personal default remains if a race created another.
      if (created.isDefault) {
        await tx.terminalPortfolio.updateMany({
          where: {
            ownerType: "PERSONAL",
            ownerUserId: user.id,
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
        description: `Created portfolio ${created.name}`,
        metadata: {
          source: "CUSTOMER_APP",
          severity: "action",
          outcome: "SUCCEEDED",
          portfolioId: created.id,
          portfolioName: created.name,
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const metadata = await writeAuditLogInTransaction(tx, auditInput);
      return { row: created, auditInput, metadata };
    });

    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    await notifyAuditLogAfterCommit(result.auditInput, result.metadata);
    const row = result.row;

    return toSummary(
      {
        id: row.id,
        name: row.name,
        ownerType: "personal",
        ownerUserId: row.ownerUserId,
        ownerLabel: "Personal",
        createdByUserId: row.createdByUserId,
        status: "active",
        isDefault: row.isDefault,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      user,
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
        },
      });

      // Clear last-selected pointers so archived portfolios cannot remain selected.
      await tx.userTerminalSettings.updateMany({
        where: { lastSelectedPortfolioId: portfolioId },
        data: { lastSelectedPortfolioId: null },
      });

      // If this was the personal default, promote the oldest remaining active personal portfolio.
      if (archived.ownerType === "PERSONAL" && archived.ownerUserId) {
        const nextDefault = await tx.terminalPortfolio.findFirst({
          where: {
            ownerType: "PERSONAL",
            ownerUserId: archived.ownerUserId,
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
  if (portfolio.ownerType !== "personal" || portfolio.ownerUserId !== user.id) {
    throw new Error("Portfolio not found or access denied");
  }
}
