/**
 * Redmont Market Access-owned brokerage state — PostgreSQL is authoritative.
 * Does not fabricate quotes, valuations, or successful TSE trades.
 */
import type {
  Holding,
  OrderRecord,
  OrderSide,
  OrderStatus,
  OrderType,
  PortfolioActivityKind,
  PortfolioActivityRecord,
  PortfolioSnapshot,
  TerminalInstrumentKind,
  WatchlistItem,
} from "@/lib/terminal/types";
import { Prisma } from "@prisma/client";
import {
  decimalToNumberOrNull,
  normalizeTerminalSymbol,
  serializeMoney,
  serializePrice,
  serializeQuantity,
} from "@/lib/terminal/terminal-decimal";
import { emptyLocalPortfolioSnapshot } from "@/lib/terminal/unavailable-tse-client";
import { TerminalPersistenceUnavailableError } from "@/lib/terminal/terminal-portfolio.service";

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

function mapOrderSide(side: "BUY" | "SELL"): OrderSide {
  return side === "BUY" ? "buy" : "sell";
}

function mapOrderType(type: "MARKET" | "LIMIT"): OrderType {
  return type === "MARKET" ? "market" : "limit";
}

function mapOrderStatus(
  status: "OPEN" | "FILLED" | "CANCELLED" | "REJECTED" | "PARTIAL",
): OrderStatus {
  switch (status) {
    case "OPEN":
      return "open";
    case "FILLED":
      return "filled";
    case "CANCELLED":
      return "cancelled";
    case "REJECTED":
      return "rejected";
    case "PARTIAL":
      return "partial";
  }
}

function mapActivityKind(
  kind:
    | "CASH_DEPOSIT"
    | "CASH_WITHDRAWAL"
    | "BUY_FILL"
    | "SELL_FILL"
    | "DIVIDEND"
    | "TRADING_FEE"
    | "ADJUSTMENT"
    | "REALIZED_GAIN_LOSS",
): PortfolioActivityKind {
  switch (kind) {
    case "CASH_DEPOSIT":
      return "cash_deposit";
    case "CASH_WITHDRAWAL":
      return "cash_withdrawal";
    case "BUY_FILL":
      return "buy_fill";
    case "SELL_FILL":
      return "sell_fill";
    case "DIVIDEND":
      return "dividend";
    case "TRADING_FEE":
      return "trading_fee";
    case "ADJUSTMENT":
      return "adjustment";
    case "REALIZED_GAIN_LOSS":
      return "realized_gain_loss";
  }
}

function emptySeries() {
  return {
    "1D": [] as { t: number; v: number }[],
    "1W": [] as { t: number; v: number }[],
    "1M": [] as { t: number; v: number }[],
    "3M": [] as { t: number; v: number }[],
    "1Y": [] as { t: number; v: number }[],
    ALL: [] as { t: number; v: number }[],
  };
}

/**
 * Build a portfolio snapshot from local DB only.
 * Total value falls back to authoritative cash; market-dependent fields remain unavailable.
 */
export async function getLocalPortfolioSnapshot(portfolioId: string): Promise<PortfolioSnapshot> {
  const prisma = await requirePrisma();
  try {
    const [cashAccount, positions] = await Promise.all([
      prisma.terminalPortfolioCashAccount.findUnique({ where: { portfolioId } }),
      prisma.terminalPosition.findMany({
        where: { portfolioId },
        orderBy: [{ symbol: "asc" }],
      }),
    ]);

    if (!cashAccount) {
      // Idempotent repair for legacy rows missing a cash account.
      await prisma.terminalPortfolioCashAccount.create({
        data: {
          portfolioId,
          availableCash: 0,
          reservedCash: 0,
        },
      });
      return emptyLocalPortfolioSnapshot(portfolioId);
    }

    const available = serializeMoney(cashAccount.availableCash);
    const reserved = serializeMoney(cashAccount.reservedCash);
    const cashBalance = Number((available + reserved).toFixed(2));
    const realizedReturn = Number(positions.reduce(
      (sum, position) => position.instrumentKind === "CRYPTO"
        ? sum
        : sum + serializeMoney(position.realizedGainLoss),
      0,
    ).toFixed(2));
    const holdings: Holding[] = positions
      .filter((p) => serializeQuantity(p.quantity) !== 0)
      .map((p) => ({
        symbol: p.symbol,
        name: p.symbol,
        instrumentKind: p.instrumentKind,
        contractSize: p.contractSize == null ? null : serializeQuantity(p.contractSize),
        reservedMargin: serializeMoney(p.reservedMargin),
        quantity: serializeQuantity(p.quantity),
        averageCost: serializePrice(p.averageCost) ?? 0,
        realizedReturn: p.instrumentKind === "CRYPTO" ? 0 : serializeMoney(p.realizedGainLoss),
        lastPrice: null,
        marketValue: null,
        totalReturn: null,
        totalReturnPercent: null,
        dayReturn: null,
        dayReturnPercent: null,
        weightPercent: null,
        sparkline: [],
      }));

    return {
      portfolioId,
      cashBalance,
      buyingPower: available,
      holdings,
      valuationAvailable: false,
      equityValue: null,
      totalValue: cashBalance,
      dayChange: null,
      dayChangePercent: null,
      totalReturn: null,
      totalReturnPercent: null,
      realizedReturn,
      unrealizedReturn: null,
      unrealizedReturnPercent: null,
      seriesByRange: emptySeries(),
    };
  } catch (error) {
    mapDbError(error);
  }
}

function mapLocalOrderRow(row: {
  id: string;
  portfolioId: string;
  symbol: string;
  side: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT";
  status: "OPEN" | "FILLED" | "CANCELLED" | "REJECTED" | "PARTIAL";
  quantity: Prisma.Decimal;
  filledQuantity: Prisma.Decimal;
  limitPrice: Prisma.Decimal | null;
  averageFillPrice: Prisma.Decimal | null;
  estimatedValue: Prisma.Decimal | null;
  fills: { fee: Prisma.Decimal }[];
  submittedAt: Date;
  updatedAt: Date;
  rejectReason: string | null;
  instrumentKind: "STOCK" | "BOND" | "FUTURES" | "CRYPTO";
  executionVenue: "TSE" | "ROBINHOOD_CRYPTO";
  cryptoSettlement: {
    executedQuantity: Prisma.Decimal;
    grossValue: Prisma.Decimal;
    totalFee: Prisma.Decimal;
    averageExecutionPrice: Prisma.Decimal;
    priceBefore: Prisma.Decimal;
    priceAfter: Prisma.Decimal;
    customerCashDelta: Prisma.Decimal;
    wallet: { publicWalletId: string };
  } | null;
}): OrderRecord {
  const settlement = row.cryptoSettlement;
  let priceImpactPercent: string | null = null;
  if (settlement) {
    const before = Number.parseFloat(settlement.priceBefore.toString());
    const after = Number.parseFloat(settlement.priceAfter.toString());
    if (Number.isFinite(before) && before !== 0 && Number.isFinite(after)) {
      priceImpactPercent = (((after - before) / before) * 100).toFixed(4);
    }
  }

  const avgFill = settlement
    ? serializePrice(settlement.averageExecutionPrice)
    : serializePrice(row.averageFillPrice);
  const filledFees = row.fills.length > 0
    ? serializeMoney(row.fills.reduce((total, fill) => total.add(fill.fee), new Prisma.Decimal(0)))
    : null;

  return {
    id: row.id,
    portfolioId: row.portfolioId,
    symbol: row.symbol,
    name: row.symbol,
    side: mapOrderSide(row.side),
    type: mapOrderType(row.orderType),
    status: mapOrderStatus(row.status),
    quantity: serializeQuantity(row.quantity),
    filledQuantity: serializeQuantity(
      settlement ? settlement.executedQuantity : row.filledQuantity,
    ),
    limitPrice: serializePrice(row.limitPrice),
    averageFillPrice: avgFill,
    estimatedValue: settlement
      ? serializeMoney(settlement.grossValue)
      : row.estimatedValue
        ? serializeMoney(row.estimatedValue)
        : 0,
    fee: settlement
      ? serializeMoney(settlement.totalFee)
      : filledFees,
    ...((row.instrumentKind === "STOCK" || row.instrumentKind === "BOND" || row.instrumentKind === "FUTURES") && row.executionVenue === "TSE"
      ? { platformFee: filledFees, marketFee: 0 }
      : {}),
    submittedAt: row.submittedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    rejectReason: row.rejectReason,
    instrumentKind: row.instrumentKind,
    executionVenue: row.executionVenue,
    cryptoSettlement: settlement
      ? {
          executedQuantity: settlement.executedQuantity.toString(),
          grossTradeValue: serializeMoney(settlement.grossValue).toFixed(2),
          totalFee: serializeMoney(settlement.totalFee).toFixed(2),
          averageExecutionPrice:
            avgFill != null ? avgFill.toFixed(8).replace(/\.?0+$/, "") : null,
          priceImpactPercent,
          customerCashDelta: serializeMoney(settlement.customerCashDelta).toFixed(2),
          walletPublicId: settlement.wallet.publicWalletId,
        }
      : row.instrumentKind === "CRYPTO"
        ? null
        : undefined,
  };
}

export async function listLocalOrders(portfolioId: string): Promise<OrderRecord[]> {
  const prisma = await requirePrisma();
  try {
    const rows = await prisma.terminalOrder.findMany({
      where: { portfolioId },
      include: {
        fills: { select: { fee: true } },
        cryptoSettlement: {
          include: { wallet: { select: { publicWalletId: true } } },
        },
      },
      orderBy: [{ submittedAt: "desc" }],
    });
    return rows.map(mapLocalOrderRow);
  } catch (error) {
    mapDbError(error);
  }
}

export async function listLocalOrdersForPortfolios(portfolioIds: string[]): Promise<OrderRecord[]> {
  if (portfolioIds.length === 0) return [];
  const prisma = await requirePrisma();
  try {
    const rows = await prisma.terminalOrder.findMany({
      where: { portfolioId: { in: portfolioIds } },
      include: {
        fills: { select: { fee: true } },
        cryptoSettlement: {
          include: { wallet: { select: { publicWalletId: true } } },
        },
      },
      orderBy: [{ submittedAt: "desc" }],
      take: 50,
    });
    return rows.map(mapLocalOrderRow);
  } catch (error) {
    mapDbError(error);
  }
}

export async function listLocalPortfolioActivity(
  portfolioId: string,
): Promise<PortfolioActivityRecord[]> {
  const prisma = await requirePrisma();
  try {
    const rows = await prisma.terminalPortfolioActivity.findMany({
      where: { portfolioId },
      orderBy: [{ occurredAt: "desc" }],
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      portfolioId: row.portfolioId,
      kind: mapActivityKind(row.kind),
      occurredAt: row.occurredAt.toISOString(),
      amount: serializeMoney(row.amount),
      symbol: row.symbol,
      quantity: decimalToNumberOrNull(row.quantity),
      price: serializePrice(row.price),
      orderId: row.orderId,
      description: row.description,
      cashAfter: row.cashAfter ? serializeMoney(row.cashAfter) : null,
    }));
  } catch (error) {
    mapDbError(error);
  }
}

/** Ensure a default empty watchlist exists for the selected personal or business account. */
export async function ensureDefaultWatchlist(
  userId: string,
  businessAccountId: string | null = null,
): Promise<string> {
  const prisma = await requirePrisma();
  const accountScopeKey = businessAccountId ? `business:${businessAccountId}` : "personal";
  try {
    if (businessAccountId) {
      const ownedAccount = await prisma.terminalBusinessAccount.findFirst({
        where: { id: businessAccountId, ownerUserId: userId },
        select: { id: true },
      });
      if (!ownedAccount) throw new Error("Business account not found or access denied.");
    }

    const existingDefault = await prisma.terminalWatchlist.findFirst({
      where: { userId, accountScopeKey, isDefault: true },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    if (existingDefault) return existingDefault.id;

    // Prefer an existing named row over creating a duplicate.
    const existingNamed = await prisma.terminalWatchlist.findUnique({
      where: { userId_accountScopeKey_name: { userId, accountScopeKey, name: "Watchlist" } },
      select: { id: true, isDefault: true },
    });
    if (existingNamed) {
      if (!existingNamed.isDefault) {
        await prisma.terminalWatchlist.update({
          where: { id: existingNamed.id },
          data: { isDefault: true },
        });
      }
      return existingNamed.id;
    }

    try {
      const created = await prisma.terminalWatchlist.create({
        data: {
          userId,
          businessAccountId,
          accountScopeKey,
          name: "Watchlist",
          isDefault: true,
        },
      });
      return created.id;
    } catch (error) {
      // Concurrent Terminal loaders can race on first create.
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        const raced = await prisma.terminalWatchlist.findFirst({
          where: {
            userId,
            accountScopeKey,
            OR: [{ isDefault: true }, { name: "Watchlist" }],
          },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });
        if (raced) return raced.id;
      }
      throw error;
    }
  } catch (error) {
    mapDbError(error);
  }
}

export async function listLocalWatchlistItems(
  userId: string,
  businessAccountId: string | null = null,
): Promise<WatchlistItem[]> {
  const prisma = await requirePrisma();
  try {
    const watchlistId = await ensureDefaultWatchlist(userId, businessAccountId);
    const items = await prisma.terminalWatchlistItem.findMany({
      where: { watchlistId },
      orderBy: [{ createdAt: "asc" }],
    });
    // Quotes unavailable without TSE — list symbols only (crypto enrichment is layered on).
    return items.map((item) => ({
      symbol: item.symbol,
      name: item.symbol,
      lastPrice: null,
      dayChange: null,
      dayChangePercent: null,
      sparkline: [],
      tradingStatus: "unavailable" as const,
      quoteAvailable: false,
      instrumentKind: item.instrumentKind,
    }));
  } catch (error) {
    mapDbError(error);
  }
}

/**
 * Enrich stored watchlist rows with Redmont Market Access crypto quotes when symbols are live crypto assets.
 * Stock quotes still come from TSE when that path is wired; otherwise symbols stay listed.
 */
export async function enrichWatchlistWithCryptoQuotes(
  items: WatchlistItem[],
): Promise<WatchlistItem[]> {
  if (items.length === 0) return items;
  const { isTerminalCryptoSymbol } = await import("@/lib/terminal/crypto/crypto-symbols");
  const cryptoSymbols = items.map((i) => i.symbol).filter((s) => isTerminalCryptoSymbol(s));
  if (cryptoSymbols.length === 0) {
    return items.map((item) => ({
      ...item,
      instrumentKind: item.instrumentKind ?? "STOCK",
    }));
  }

  try {
    const { listVisibleCryptoAssets } = await import(
      "@/lib/terminal/crypto/crypto-market-read.service"
    );
    const assets = await listVisibleCryptoAssets({ includeHalted: true });
    const bySymbol = new Map(assets.map((a) => [a.symbol, a]));

    return items.map((item) => {
      const crypto = bySymbol.get(item.symbol);
      if (!crypto) {
        return {
          ...item,
          instrumentKind: isTerminalCryptoSymbol(item.symbol) ? "CRYPTO" : (item.instrumentKind ?? "STOCK"),
        };
      }
      const lastPrice = Number.parseFloat(crypto.currentPrice);
      const dayChange =
        crypto.dayChange == null ? null : Number.parseFloat(crypto.dayChange);
      const dayChangePercent =
        crypto.dayChangePercent == null ? null : Number.parseFloat(crypto.dayChangePercent);
      const tradingStatus: WatchlistItem["tradingStatus"] = crypto.tradingCapabilities.canBuy
        ? "trading"
        : crypto.status === "HALTED"
          ? "halted"
          : "delayed";
      return {
        symbol: item.symbol,
        name: crypto.displayName,
        lastPrice: Number.isFinite(lastPrice) ? lastPrice : null,
        dayChange: dayChange != null && Number.isFinite(dayChange) ? dayChange : null,
        dayChangePercent:
          dayChangePercent != null && Number.isFinite(dayChangePercent) ? dayChangePercent : null,
        sparkline: [],
        tradingStatus,
        quoteAvailable: Number.isFinite(lastPrice),
        instrumentKind: "CRYPTO",
      };
    });
  } catch {
    return items.map((item) => ({
      ...item,
      instrumentKind: isTerminalCryptoSymbol(item.symbol) ? "CRYPTO" : (item.instrumentKind ?? "STOCK"),
    }));
  }
}

/**
 * Add a symbol after directory validation (TSE stock or Redmont Market Access crypto).
 */
export async function addLocalWatchlistSymbol(
  userId: string,
  symbol: string,
  options: { validated: boolean },
  businessAccountId: string | null = null,
  instrumentKind: TerminalInstrumentKind = "STOCK",
): Promise<WatchlistItem[]> {
  if (!options.validated) {
    throw new Error("Cannot add watchlist symbols until the market directory is available");
  }
  const normalized = normalizeTerminalSymbol(symbol);
  if (!normalized) throw new Error("Symbol is required");

  const prisma = await requirePrisma();
  try {
    const watchlistId = await ensureDefaultWatchlist(userId, businessAccountId);
    await prisma.terminalWatchlistItem.upsert({
      where: {
        watchlistId_symbol_instrumentKind: { watchlistId, symbol: normalized, instrumentKind },
      },
      create: { watchlistId, symbol: normalized, instrumentKind },
      update: {},
    });
    return enrichWatchlistWithCryptoQuotes(await listLocalWatchlistItems(userId, businessAccountId));
  } catch (error) {
    mapDbError(error);
  }
}

/** Add a filled security purchase to the user's default watchlist without loading quotes. */
export async function addPurchasedSecurityToDefaultWatchlist(
  userId: string,
  symbol: string,
  businessAccountId: string | null = null,
  instrumentKind: Exclude<TerminalInstrumentKind, "CRYPTO"> = "STOCK",
): Promise<void> {
  const normalized = normalizeTerminalSymbol(symbol);
  if (!normalized) return;

  const prisma = await requirePrisma();
  try {
    const watchlistId = await ensureDefaultWatchlist(userId, businessAccountId);
    await prisma.terminalWatchlistItem.upsert({
      where: {
        watchlistId_symbol_instrumentKind: { watchlistId, symbol: normalized, instrumentKind },
      },
      create: { watchlistId, symbol: normalized, instrumentKind },
      update: {},
    });
  } catch (error) {
    mapDbError(error);
  }
}

export async function removeLocalWatchlistSymbol(
  userId: string,
  symbol: string,
  businessAccountId: string | null = null,
  instrumentKind: TerminalInstrumentKind = "STOCK",
): Promise<WatchlistItem[]> {
  const normalized = normalizeTerminalSymbol(symbol);
  const prisma = await requirePrisma();
  try {
    const watchlistId = await ensureDefaultWatchlist(userId, businessAccountId);
    await prisma.terminalWatchlistItem.deleteMany({
      where: { watchlistId, symbol: normalized, instrumentKind },
    });
    return enrichWatchlistWithCryptoQuotes(await listLocalWatchlistItems(userId, businessAccountId));
  } catch (error) {
    mapDbError(error);
  }
}

export async function isSymbolOnWatchlist(
  userId: string,
  symbol: string,
  businessAccountId: string | null = null,
): Promise<boolean> {
  const normalized = normalizeTerminalSymbol(symbol);
  const items = await listLocalWatchlistItems(userId, businessAccountId);
  return items.some((item) => item.symbol === normalized);
}
