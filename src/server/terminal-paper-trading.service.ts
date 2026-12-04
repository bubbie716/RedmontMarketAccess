import type { CancelOrderResult, OrderPreviewInput, OrderPreviewResult, OrderRecord, PortfolioActivityRecord, PortfolioSnapshot, PricePoint, SecurityDetail, SecuritySummary, SubmitOrderResult, TerminalPortfolioSummary, TseMarketClient } from "@/lib/terminal/types";
import type { RobinhoodUser } from "@/lib/auth/types";
import { validateOrderPreview } from "@/lib/terminal/order-validation";
import { estimateTerminalTradingFee } from "@/lib/terminal/trading-fees";
import { tseTradingDayStart } from "@/lib/terminal/trading-hours";
import { Prisma } from "@prisma/client";
import { isPaperTradingEnabled } from "@/server/paper-trading-mode.service";

const STARTING_CASH_CENTS = 10_000_000;
const PAPER_FEE_RATE_LABEL = "2.5% RMA fee";

type PaperPosition = {
  symbol: string;
  name: string;
  instrumentKind: "STOCK" | "BOND";
  quantity: number;
  averageCost: number;
  realizedReturn: number;
};

type PaperPortfolio = {
  id: string;
  name: string;
  status: "active" | "archived";
  isDefault: boolean;
  createdAt: string;
  cashCents: number;
  capitalCents: number;
  holdings: PaperPosition[];
};

type PaperOrder = OrderRecord & { clientKey?: string | null };

type PaperState = {
  version: 1;
  selectedPortfolioId: string;
  portfolios: PaperPortfolio[];
  orders: PaperOrder[];
  activity: PortfolioActivityRecord[];
};

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function cents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100);
}

function money(centsValue: number): number {
  return Number((centsValue / 100).toFixed(2));
}

function emptySeries(): PortfolioSnapshot["seriesByRange"] {
  return { "1D": [], "1W": [], "1M": [], "3M": [], "1Y": [], ALL: [] };
}

function newPaperState(): PaperState {
  const now = new Date().toISOString();
  const portfolioId = `paper_${crypto.randomUUID()}`;
  return {
    version: 1,
    selectedPortfolioId: portfolioId,
    portfolios: [{
      id: portfolioId,
      name: "Paper",
      status: "active",
      isDefault: true,
      createdAt: now,
      cashCents: STARTING_CASH_CENTS,
      capitalCents: STARTING_CASH_CENTS,
      holdings: [],
    }],
    orders: [],
    activity: [],
  };
}

function parsePaperState(value: Prisma.JsonValue): PaperState {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Paper account data is unavailable.");
  }
  const state = value as unknown as PaperState;
  if (
    state.version !== 1 ||
    typeof state.selectedPortfolioId !== "string" ||
    !Array.isArray(state.portfolios) ||
    !Array.isArray(state.orders) ||
    !Array.isArray(state.activity)
  ) {
    throw new Error("Paper account data could not be read safely.");
  }
  return state;
}

async function getPrisma() {
  const { isDatabaseConfigured, prisma } = await import("@/server/db");
  if (!isDatabaseConfigured()) throw new Error("Paper trading records are unavailable.");
  return prisma;
}

async function ensureAccount(userId: string): Promise<void> {
  const prisma = await getPrisma();
  await prisma.terminalPaperAccount.upsert({
    where: { userId },
    create: { userId, state: newPaperState() as unknown as Prisma.InputJsonValue },
    update: {},
  });
}

async function readState(userId: string): Promise<PaperState> {
  await ensureAccount(userId);
  const prisma = await getPrisma();
  const row = await prisma.terminalPaperAccount.findUnique({ where: { userId }, select: { state: true } });
  if (!row) throw new Error("Paper account could not be opened.");
  return parsePaperState(row.state);
}

async function updateState<T>(userId: string, update: (state: PaperState) => { value: T; changed?: boolean }): Promise<T> {
  await ensureAccount(userId);
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "TerminalPaperAccount" WHERE "userId" = ${userId} FOR UPDATE`;
    const row = await tx.terminalPaperAccount.findUnique({ where: { userId }, select: { state: true } });
    if (!row) throw new Error("Paper account could not be opened.");
    const state = parsePaperState(row.state);
    const result = update(state);
    if (result.changed !== false) {
      await tx.terminalPaperAccount.update({
        where: { userId },
        data: { state: state as unknown as Prisma.InputJsonValue },
      });
    }
    return result.value;
  });
}

function activePortfolios(state: PaperState): PaperPortfolio[] {
  return state.portfolios.filter((portfolio) => portfolio.status === "active");
}

function getPortfolio(state: PaperState, portfolioId: string): PaperPortfolio {
  const portfolio = state.portfolios.find((row) => row.id === portfolioId && row.status === "active");
  if (!portfolio) throw new Error("Paper portfolio not found or unavailable.");
  return portfolio;
}

function reservedCashCents(state: PaperState, portfolioId: string): number {
  return state.orders
    .filter((order) => order.portfolioId === portfolioId && order.status === "open" && order.side === "buy")
    .reduce((total, order) => {
      const quantity = Math.max(0, order.quantity - order.filledQuantity);
      const price = order.limitPrice ?? (order.quantity > 0 ? order.estimatedValue / order.quantity : 0);
      const gross = roundMoney(quantity * price);
      return total + cents(gross + estimateTerminalTradingFee(gross));
    }, 0);
}

function reservedShares(state: PaperState, portfolioId: string, symbol: string, kind: "STOCK" | "BOND"): number {
  return state.orders
    .filter((order) => order.portfolioId === portfolioId && order.symbol === symbol && (order.instrumentKind ?? "STOCK") === kind && order.status === "open" && order.side === "sell")
    .reduce((total, order) => total + Math.max(0, order.quantity - order.filledQuantity), 0);
}

function summaryBase(portfolio: PaperPortfolio, userId: string, values?: { totalValue?: number | null; dayChange?: number | null; dayChangePercent?: number | null; valuationAvailable?: boolean; equityValue?: number | null; cashBalance?: number | null; buyingPower?: number | null }): TerminalPortfolioSummary {
  const cashBalance = values?.cashBalance ?? money(portfolio.cashCents);
  return {
    id: portfolio.id,
    name: portfolio.name,
    ownerType: "personal",
    ownerUserId: userId,
    ownerLabel: "Personal",
    status: portfolio.status,
    isDefault: portfolio.isDefault,
    totalValue: values?.totalValue ?? cashBalance,
    dayChange: values?.dayChange ?? null,
    dayChangePercent: values?.dayChangePercent ?? null,
    valuationAvailable: values?.valuationAvailable ?? false,
    cashBalance,
    buyingPower: values?.buyingPower ?? cashBalance,
    capabilities: { canView: true, canTrade: portfolio.status === "active", canRename: true, canArchive: true },
  };
}

function quoteKey(symbol: string, kind: "STOCK" | "BOND"): string {
  return `${kind}:${symbol.toUpperCase()}`;
}

async function fetchQuotes(portfolios: PaperPortfolio[], client: TseMarketClient): Promise<Map<string, SecuritySummary | null>> {
  const unique = new Map<string, { symbol: string; kind: "STOCK" | "BOND" }>();
  for (const portfolio of portfolios) {
    for (const holding of portfolio.holdings) {
      if (holding.quantity > 0) unique.set(quoteKey(holding.symbol, holding.instrumentKind), { symbol: holding.symbol, kind: holding.instrumentKind });
    }
  }
  const entries = await Promise.all([...unique.entries()].map(async ([key, instrument]) => {
    const quote = await client.getQuote(instrument.symbol, instrument.kind).catch(() => null);
    return [key, quote] as const;
  }));
  return new Map(entries);
}

function activityDayChange(state: PaperState, portfolio: PaperPortfolio, position: PaperPosition, quote: SecuritySummary): number | null {
  const start = tseTradingDayStart(new Date()).getTime();
  const fills = state.activity.filter((row) => row.portfolioId === portfolio.id && Date.parse(row.occurredAt) >= start && row.symbol === position.symbol);
  let boughtQuantity = 0;
  let boughtValue = 0;
  let soldQuantity = 0;
  let soldValue = 0;
  let fees = 0;
  for (const row of fills) {
    if (row.kind === "buy_fill") {
      boughtQuantity += row.quantity ?? 0;
      boughtValue += Math.abs(row.amount);
    } else if (row.kind === "sell_fill") {
      soldQuantity += row.quantity ?? 0;
      soldValue += row.amount;
    } else if (row.kind === "trading_fee") {
      fees += Math.abs(row.amount);
    }
  }
  const openingQuantity = position.quantity - boughtQuantity + soldQuantity;
  if (openingQuantity < -0.00000001) return null;
  return roundMoney(position.quantity * quote.lastPrice - openingQuantity * quote.previousClose - boughtValue + soldValue - fees);
}

function buildSnapshot(state: PaperState, portfolio: PaperPortfolio, quotes: Map<string, SecuritySummary | null>): PortfolioSnapshot {
  const holdings = portfolio.holdings.filter((holding) => holding.quantity > 0).map((position) => {
    const quote = quotes.get(quoteKey(position.symbol, position.instrumentKind)) ?? null;
    const lastPrice = quote && quote.lastPrice > 0 ? quote.lastPrice : null;
    const marketValue = lastPrice == null ? null : roundMoney(position.quantity * lastPrice);
    const totalReturn = lastPrice == null ? null : roundMoney((lastPrice - position.averageCost) * position.quantity);
    const dayReturn = quote ? activityDayChange(state, portfolio, position, quote) : null;
    return {
      symbol: position.symbol,
      name: position.name,
      instrumentKind: position.instrumentKind,
      quantity: position.quantity,
      averageCost: position.averageCost,
      lastPrice,
      marketValue,
      totalReturn,
      totalReturnPercent: position.averageCost > 0 && totalReturn != null ? (totalReturn / (position.quantity * position.averageCost)) * 100 : null,
      realizedReturn: position.realizedReturn,
      dayReturn,
      dayReturnPercent: quote && quote.previousClose > 0 && dayReturn != null ? (dayReturn / (position.quantity * quote.previousClose)) * 100 : null,
      weightPercent: null,
      sparkline: quote?.sparkline ?? [],
    };
  });

  const valuationAvailable = holdings.every((holding) => holding.marketValue != null);
  const equityValue = valuationAvailable ? roundMoney(holdings.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0)) : null;
  const cashBalance = money(portfolio.cashCents);
  const totalValue = valuationAvailable && equityValue != null ? roundMoney(cashBalance + equityValue) : cashBalance;
  const unrealizedReturn = valuationAvailable ? roundMoney(holdings.reduce((sum, holding) => sum + (holding.totalReturn ?? 0), 0)) : null;
  const dayChange = valuationAvailable ? roundMoney(holdings.reduce((sum, holding) => sum + (holding.dayReturn ?? 0), 0)) : null;
  const priorTotal = dayChange == null ? null : totalValue - dayChange;
  const realizedReturn = roundMoney(portfolio.holdings.reduce((sum, holding) => sum + holding.realizedReturn, 0));
  return {
    portfolioId: portfolio.id,
    cashBalance,
    buyingPower: money(Math.max(0, portfolio.cashCents - reservedCashCents(state, portfolio.id))),
    holdings: holdings.map((holding) => ({ ...holding, weightPercent: equityValue && holding.marketValue != null ? (holding.marketValue / equityValue) * 100 : 0 })),
    valuationAvailable,
    equityValue,
    totalValue,
    dayChange,
    dayChangePercent: dayChange == null || priorTotal == null || Math.abs(priorTotal) < 0.005 ? null : (dayChange / Math.abs(priorTotal)) * 100,
    totalReturn: valuationAvailable ? roundMoney(totalValue - money(portfolio.capitalCents)) : null,
    totalReturnPercent: valuationAvailable && portfolio.capitalCents > 0 ? ((totalValue - money(portfolio.capitalCents)) / money(portfolio.capitalCents)) * 100 : null,
    realizedReturn,
    unrealizedReturn,
    unrealizedReturnPercent: unrealizedReturn != null ? (holdings.reduce((sum, holding) => sum + holding.quantity * holding.averageCost, 0) > 0 ? unrealizedReturn / holdings.reduce((sum, holding) => sum + holding.quantity * holding.averageCost, 0) * 100 : 0) : null,
    seriesByRange: emptySeries(),
  };
}

function summaryFor(state: PaperState, portfolio: PaperPortfolio, userId: string, quotes: Map<string, SecuritySummary | null>): TerminalPortfolioSummary {
  const snapshot = buildSnapshot(state, portfolio, quotes);
  return {
    ...summaryBase(portfolio, userId, snapshot),
    buyingPower: snapshot.buyingPower,
    cashBalance: snapshot.cashBalance,
    totalValue: snapshot.totalValue,
    valuationAvailable: snapshot.valuationAvailable,
  };
}

function appendActivity(state: PaperState, activity: PortfolioActivityRecord): void {
  state.activity.unshift(activity);
  if (state.activity.length > 2_000) state.activity.length = 2_000;
}

function findPosition(portfolio: PaperPortfolio, symbol: string, kind: "STOCK" | "BOND"): PaperPosition | undefined {
  return portfolio.holdings.find((holding) => holding.symbol === symbol && holding.instrumentKind === kind);
}

function applyFill(state: PaperState, portfolio: PaperPortfolio, order: PaperOrder, price: number): void {
  const gross = roundMoney(order.quantity * price);
  const fee = roundMoney(estimateTerminalTradingFee(gross));
  const grossCents = cents(gross);
  const feeCents = cents(fee);
  const now = new Date().toISOString();
  const kind = order.instrumentKind === "BOND" ? "BOND" : "STOCK";
  let position = findPosition(portfolio, order.symbol, kind);

  if (order.side === "buy") {
    const debit = grossCents + feeCents;
    if (portfolio.cashCents < debit) throw new Error("Insufficient paper buying power for this order.");
    portfolio.cashCents -= debit;
    if (!position) {
      position = { symbol: order.symbol, name: order.name, instrumentKind: kind, quantity: 0, averageCost: 0, realizedReturn: 0 };
      portfolio.holdings.push(position);
    }
    const nextQuantity = position.quantity + order.quantity;
    position.averageCost = Number(((position.quantity * position.averageCost + gross + fee) / nextQuantity).toFixed(6));
    position.quantity = nextQuantity;
    appendActivity(state, {
      id: crypto.randomUUID(), portfolioId: portfolio.id, kind: "buy_fill", occurredAt: now, amount: -gross,
      symbol: order.symbol, quantity: order.quantity, price, orderId: order.id,
      description: `Bought ${order.quantity} ${order.symbol} in paper trading`, cashAfter: money(portfolio.cashCents),
    });
  } else {
    if (!position || position.quantity < order.quantity) throw new Error("Insufficient paper holdings for this order.");
    const realized = roundMoney(gross - fee - position.averageCost * order.quantity);
    portfolio.cashCents += grossCents - feeCents;
    position.quantity -= order.quantity;
    position.realizedReturn = roundMoney(position.realizedReturn + realized);
    if (position.quantity <= 0) {
      position.quantity = 0;
      portfolio.holdings = portfolio.holdings.filter((holding) => holding !== position);
    }
    appendActivity(state, {
      id: crypto.randomUUID(), portfolioId: portfolio.id, kind: "sell_fill", occurredAt: now, amount: gross,
      symbol: order.symbol, quantity: order.quantity, price, orderId: order.id,
      description: `Sold ${order.quantity} ${order.symbol} in paper trading`, cashAfter: money(portfolio.cashCents),
    });
  }

  order.status = "filled";
  order.filledQuantity = order.quantity;
  order.averageFillPrice = price;
  order.estimatedValue = gross;
  order.fee = fee;
  order.platformFee = fee;
  order.marketFee = 0;
  order.updatedAt = now;
  order.rejectReason = null;
  delete order.executionVenue;
  appendActivity(state, {
    id: crypto.randomUUID(), portfolioId: portfolio.id, kind: "trading_fee", occurredAt: now, amount: -fee,
    symbol: order.symbol, quantity: order.quantity, price, orderId: order.id,
    description: `${PAPER_FEE_RATE_LABEL} on paper ${order.side} order`, cashAfter: money(portfolio.cashCents),
  });
}

async function refreshOpenLimitOrders(userId: string, client: TseMarketClient): Promise<void> {
  const state = await readState(userId);
  const orders = state.orders.filter((order) => order.status === "open" && order.type === "limit");
  if (!orders.length) return;
  const instruments = new Map<string, { symbol: string; kind: "STOCK" | "BOND" }>();
  for (const order of orders) instruments.set(quoteKey(order.symbol, order.instrumentKind === "BOND" ? "BOND" : "STOCK"), { symbol: order.symbol, kind: order.instrumentKind === "BOND" ? "BOND" : "STOCK" });
  const quotes = new Map<string, SecuritySummary | null>(await Promise.all([...instruments].map(async ([key, instrument]) => [key, await client.getQuote(instrument.symbol, instrument.kind).catch(() => null)] as const)));
  const purchasedSecurities = new Map<string, { symbol: string; kind: "STOCK" | "BOND" }>();
  await updateState(userId, (current) => {
    let changed = false;
    for (const order of current.orders) {
      if (order.status !== "open" || order.type !== "limit" || order.limitPrice == null) continue;
      const quote = quotes.get(quoteKey(order.symbol, order.instrumentKind === "BOND" ? "BOND" : "STOCK"));
      if (!quote || quote.lastPrice <= 0) continue;
      const crossed = order.side === "buy" ? quote.lastPrice <= order.limitPrice : quote.lastPrice >= order.limitPrice;
      if (!crossed) continue;
      try {
        const portfolio = getPortfolio(current, order.portfolioId);
        applyFill(current, portfolio, order, quote.lastPrice);
        if (order.side === "buy") {
          const kind = order.instrumentKind === "BOND" ? "BOND" : "STOCK";
          purchasedSecurities.set(quoteKey(order.symbol, kind), { symbol: order.symbol, kind });
        }
        changed = true;
      } catch {
        // Leave the order open for a later quote/reconciliation if its reserve is inconsistent.
      }
    }
    return { value: undefined, changed };
  });
  if (purchasedSecurities.size > 0) {
    const { maybeAddPaperSecurityPurchaseToWatchlist } = await import(
      "@/server/terminal-watchlist-preferences.service"
    );
    await Promise.all([...purchasedSecurities.values()].map(({ symbol, kind }) =>
      maybeAddPaperSecurityPurchaseToWatchlist(userId, symbol, kind),
    ));
  }
}

function orderPreview(state: PaperState, portfolio: PaperPortfolio, input: OrderPreviewInput, security: SecurityDetail | null, marketStatus: Awaited<ReturnType<TseMarketClient["getMarketStatus"]>>["status"]): OrderPreviewResult {
  const position = findPosition(portfolio, input.symbol.trim().toUpperCase(), input.instrumentKind === "BOND" ? "BOND" : "STOCK");
  const held = position ? {
    symbol: position.symbol, name: position.name, instrumentKind: position.instrumentKind, quantity: Math.max(0, position.quantity - reservedShares(state, portfolio.id, position.symbol, position.instrumentKind)),
    averageCost: position.averageCost, lastPrice: security?.lastPrice ?? null,
    marketValue: security ? roundMoney(position.quantity * security.lastPrice) : null,
    totalReturn: null, totalReturnPercent: null, dayReturn: null, dayReturnPercent: null, weightPercent: null, sparkline: [],
  } : null;
  return validateOrderPreview({
    order: { ...input, symbol: input.symbol.trim().toUpperCase() },
    security,
    marketStatus,
    buyingPower: money(Math.max(0, portfolio.cashCents - reservedCashCents(state, portfolio.id))),
    holding: held,
  });
}

async function readSecurity(client: TseMarketClient, symbol: string, kind: "STOCK" | "BOND"): Promise<SecurityDetail | null> {
  const detail = await client.getSecurity(symbol, kind).catch(() => null);
  if (!detail) return null;
  const quote = await client.getQuote(symbol, kind).catch(() => null);
  return quote ? { ...detail, ...quote, instrumentKind: kind } : { ...detail, instrumentKind: kind };
}

export async function getPaperHome(user: RobinhoodUser, client: TseMarketClient) {
  await refreshOpenLimitOrders(user.id, client);
  const state = await readState(user.id);
  const active = activePortfolios(state);
  const [quotes, marketStatus, securities, watchlist] = await Promise.all([
    fetchQuotes(active, client),
    client.getMarketStatus(),
    client.listSecurities(undefined, "STOCK").catch(() => []),
    import("@/lib/terminal/terminal-local.service").then(({ listLocalWatchlistItems }) => listLocalWatchlistItems(user.id)).catch(() => []),
  ]);
  const portfolios = active.map((portfolio) => summaryFor(state, portfolio, user.id, quotes));
  const combinedValue = roundMoney(portfolios.reduce((total, portfolio) => total + (portfolio.totalValue ?? portfolio.cashBalance ?? 0), 0));
  const changes = portfolios.map((portfolio) => portfolio.dayChange).filter((value): value is number => value != null);
  const combinedDayChange = changes.length ? roundMoney(changes.reduce((total, value) => total + value, 0)) : null;
  const previousValue = combinedDayChange == null ? null : combinedValue - combinedDayChange;
  const watchlistPreview = await import("@/server/terminal-market-data.service").then(({ quoteWatchlistItems }) => quoteWatchlistItems(watchlist.filter((item) => item.instrumentKind !== "CRYPTO").slice(0, 5), client)).catch(() => []);
  const marketRows = securities.filter((security) => security.tradingStatus !== "halted");
  return {
    mode: client.mode,
    dashboard: {
      marketStatus,
      marketDataAvailable: securities.length > 0,
      combinedValue,
      combinedDayChange,
      combinedDayChangePercent: combinedDayChange == null || previousValue == null || Math.abs(previousValue) < 0.005 ? null : (combinedDayChange / Math.abs(previousValue)) * 100,
      portfolios,
      watchlistPreview,
      movers: {
        gainers: [...marketRows].sort((a, b) => b.dayChangePercent - a.dayChangePercent).slice(0, 5),
        losers: [...marketRows].sort((a, b) => a.dayChangePercent - b.dayChangePercent).slice(0, 5),
      },
      recentOrders: [...state.orders].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, 8),
    },
    recentCashActivity: [],
    pendingWithdrawalRequests: [],
    userDisplayName: user.minecraftUsername || user.discordUsername,
    persistence: "paper" as const,
    paperTradingEnabled: true,
  };
}

export async function getPaperPortfolioPage(user: RobinhoodUser, requestedId: string | undefined, client: TseMarketClient) {
  await refreshOpenLimitOrders(user.id, client);
  let state = await readState(user.id);
  const active = activePortfolios(state);
  const portfolioId = requestedId ?? state.selectedPortfolioId;
  if (requestedId && !active.some((portfolio) => portfolio.id === requestedId)) {
    return { mode: client.mode, portfolios: active.map((portfolio) => summaryBase(portfolio, user.id)), selectedPortfolio: null, portfolio: null, crypto: null, orders: [], activity: [], portfolioUnavailable: true as const };
  }
  const portfolio = active.find((row) => row.id === portfolioId) ?? active[0];
  if (!portfolio) return { mode: client.mode, portfolios: [], selectedPortfolio: null, portfolio: null, crypto: null, orders: [], activity: [], portfolioUnavailable: false as const };
  if (state.selectedPortfolioId !== portfolio.id) {
    await updateState(user.id, (current) => { current.selectedPortfolioId = portfolio.id; return { value: undefined }; });
    state = await readState(user.id);
  }
  const quotes = await fetchQuotes(active, client);
  return {
    mode: client.mode,
    portfolios: active.map((row) => summaryFor(state, row, user.id, quotes)),
    selectedPortfolio: summaryFor(state, portfolio, user.id, quotes),
    portfolio: buildSnapshot(state, portfolio, quotes),
    crypto: null,
    orders: state.orders.filter((order) => order.portfolioId === portfolio.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    activity: state.activity.filter((row) => row.portfolioId === portfolio.id),
    portfolioUnavailable: false as const,
  };
}

export async function getPaperOrdersPage(user: RobinhoodUser, requestedId: string | undefined, client: TseMarketClient) {
  await refreshOpenLimitOrders(user.id, client);
  const state = await readState(user.id);
  const active = activePortfolios(state);
  const portfolioId = requestedId ?? state.selectedPortfolioId;
  const portfolio = active.find((row) => row.id === portfolioId) ?? active[0];
  if (!portfolio) return { mode: client.mode, paperTradingEnabled: true, orders: [], portfolios: [], selectedPortfolio: null };
  const quotes = await fetchQuotes(active, client);
  return {
    mode: client.mode,
    paperTradingEnabled: true,
    orders: state.orders.filter((order) => order.portfolioId === portfolio.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    portfolios: active.map((row) => summaryFor(state, row, user.id, quotes)),
    selectedPortfolio: summaryFor(state, portfolio, user.id, quotes),
  };
}

export async function previewPaperOrder(user: RobinhoodUser, input: OrderPreviewInput, client: TseMarketClient): Promise<OrderPreviewResult> {
  if (!isPaperTradingEnabled()) throw new Error("Paper trading is not enabled.");
  const kind: "STOCK" | "BOND" = input.instrumentKind === "BOND" ? "BOND" : "STOCK";
  const symbol = input.symbol.trim().toUpperCase();
  const [security, marketStatus] = await Promise.all([readSecurity(client, symbol, kind), client.getMarketStatus()]);
  const state = await readState(user.id);
  let portfolio: PaperPortfolio;
  try { portfolio = getPortfolio(state, input.portfolioId); } catch {
    return { ok: false, portfolioId: input.portfolioId, symbol, side: input.side, type: input.type, quantity: input.quantity, limitPrice: input.limitPrice ?? null, estimatedValue: 0, estimatedPlatformFee: 0, estimatedMarketFee: 0, estimatedFees: 0, buyingPowerAfter: null, holdingsAfter: null, warnings: [], errors: ["Paper portfolio not found or unavailable"] };
  }
  return orderPreview(state, portfolio, { ...input, symbol, instrumentKind: kind }, security, marketStatus.status);
}

export async function submitPaperOrder(user: RobinhoodUser, input: OrderPreviewInput, client: TseMarketClient): Promise<SubmitOrderResult> {
  if (!isPaperTradingEnabled()) throw new Error("Paper trading is not enabled.");
  const kind: "STOCK" | "BOND" = input.instrumentKind === "BOND" ? "BOND" : "STOCK";
  const symbol = input.symbol.trim().toUpperCase();
  const normalized: OrderPreviewInput = { ...input, symbol, instrumentKind: kind };
  const [security, marketStatus] = await Promise.all([readSecurity(client, symbol, kind), client.getMarketStatus()]);
  const initial = await readState(user.id);
  let currentPortfolio: PaperPortfolio;
  try { currentPortfolio = getPortfolio(initial, input.portfolioId); } catch {
    return { ok: false as const, errors: ["Paper portfolio not found or unavailable."], code: "portfolio_required" as const };
  }
  const preview = orderPreview(initial, currentPortfolio, normalized, security, marketStatus.status);
  if (!preview.ok) return { ok: false as const, errors: preview.errors, code: "validation" as const };
  if (!security || security.lastPrice <= 0) return { ok: false as const, errors: ["A current market quote is unavailable."], code: "unavailable" as const };

  let purchasedSecurity: { symbol: string; kind: "STOCK" | "BOND" } | null = null;
  const result = await updateState<SubmitOrderResult>(user.id, (state) => {
    const prior = input.clientKey ? state.orders.find((order) => order.clientKey === input.clientKey && order.portfolioId === input.portfolioId) : null;
    if (prior) return { value: { ok: true as const, order: prior }, changed: false };
    let portfolio: PaperPortfolio;
    try { portfolio = getPortfolio(state, input.portfolioId); } catch {
      return { value: { ok: false as const, errors: ["Paper portfolio not found or unavailable."], code: "portfolio_required" as const }, changed: false };
    }
    const latestPreview = orderPreview(state, portfolio, normalized, security, marketStatus.status);
    if (!latestPreview.ok) return { value: { ok: false as const, errors: latestPreview.errors, code: "validation" as const }, changed: false };

    const now = new Date().toISOString();
    const order: PaperOrder = {
      id: `paper_order_${crypto.randomUUID()}`,
      portfolioId: portfolio.id,
      symbol,
      name: security.name,
      side: input.side,
      type: input.type,
      status: "open",
      quantity: input.quantity,
      filledQuantity: 0,
      limitPrice: input.type === "limit" ? input.limitPrice ?? null : null,
      averageFillPrice: null,
      estimatedValue: input.type === "limit" ? roundMoney(input.quantity * (input.limitPrice ?? 0)) : roundMoney(input.quantity * security.lastPrice),
      fee: null,
      platformFee: null,
      marketFee: 0,
      submittedAt: now,
      updatedAt: now,
      rejectReason: null,
      instrumentKind: kind,
      clientKey: input.clientKey ?? null,
    };
    state.orders.unshift(order);
    const crossesNow = input.type === "limit" && input.limitPrice != null && (input.side === "buy" ? security.lastPrice <= input.limitPrice : security.lastPrice >= input.limitPrice);
    if (input.type === "market" || crossesNow) {
      applyFill(state, portfolio, order, security.lastPrice);
      if (input.side === "buy") purchasedSecurity = { symbol, kind };
    }
    return { value: { ok: true as const, order } };
  });
  if (purchasedSecurity) {
    const { maybeAddPaperSecurityPurchaseToWatchlist } = await import(
      "@/server/terminal-watchlist-preferences.service"
    );
    await maybeAddPaperSecurityPurchaseToWatchlist(
      user.id,
      purchasedSecurity.symbol,
      purchasedSecurity.kind,
    );
  }
  return result;
}

export async function cancelPaperOrder(user: RobinhoodUser, portfolioId: string, orderId: string): Promise<CancelOrderResult> {
  if (!isPaperTradingEnabled()) throw new Error("Paper trading is not enabled.");
  return updateState<CancelOrderResult>(user.id, (state) => {
    const order = state.orders.find((row) => row.id === orderId && row.portfolioId === portfolioId);
    if (!order || order.status !== "open") return { value: { ok: false as const, errors: ["This paper order is no longer open."] }, changed: false };
    order.status = "cancelled";
    order.updatedAt = new Date().toISOString();
    appendActivity(state, { id: crypto.randomUUID(), portfolioId, kind: "adjustment", occurredAt: order.updatedAt, amount: 0, symbol: order.symbol, quantity: order.quantity, price: order.limitPrice, orderId: order.id, description: `Cancelled paper ${order.side} order for ${order.quantity} ${order.symbol}`, cashAfter: money(getPortfolio(state, portfolioId).cashCents) });
    return { value: { ok: true as const, order } };
  });
}

export async function getPaperSecurityContext(user: RobinhoodUser, symbol: string | null, instrumentKind: "STOCK" | "BOND", requestedId: string | undefined, client: TseMarketClient, ranges: readonly ("1D" | "1W" | "1M" | "3M" | "1Y" | "ALL")[]) {
  await refreshOpenLimitOrders(user.id, client);
  let state = await readState(user.id);
  const active = activePortfolios(state);
  const portfolioId = requestedId ?? state.selectedPortfolioId;
  const selected = active.find((portfolio) => portfolio.id === portfolioId) ?? null;
  if (selected && state.selectedPortfolioId !== selected.id) {
    await updateState(user.id, (current) => { current.selectedPortfolioId = selected.id; return { value: undefined }; });
    state = await readState(user.id);
  }
  const [security, marketStatus, histories, quotes] = await Promise.all([
    symbol ? client.getSecurity(symbol, instrumentKind) : Promise.resolve(null),
    client.getMarketStatus(),
    symbol ? Promise.all(ranges.map((range) => client.getPriceHistory(symbol, range, instrumentKind).catch(() => []))) : Promise.resolve(ranges.map(() => [])),
    fetchQuotes(active, client),
  ]);
  const basePortfolios = active.map((portfolio) => {
    const summary = summaryFor(state, portfolio, user.id, quotes);
    const holding = symbol ? portfolio.holdings.find((row) => row.symbol === symbol && row.instrumentKind === instrumentKind) : null;
    return { ...summary, buyingPower: summary.buyingPower ?? 0, holdingQuantity: holding?.quantity ?? 0 };
  });
  const position = selected && symbol ? buildSnapshot(state, selected, quotes).holdings.find((holding) => holding.symbol === symbol && (holding.instrumentKind ?? "STOCK") === instrumentKind) ?? null : null;
  const selectedSummary = selected ? summaryFor(state, selected, user.id, quotes) : null;
  return {
    mode: client.mode,
    paperTradingEnabled: true,
    security,
    historyByRange: Object.fromEntries(ranges.map((range, index) => [range, histories[index] ?? []])) as Record<(typeof ranges)[number], PricePoint[]>,
    position,
    onWatchlist: false,
    buyingPower: selectedSummary?.buyingPower ?? 0,
    marketStatus,
    portfolios: basePortfolios,
    selectedPortfolio: selectedSummary,
  };
}

export async function getPaperQuickTradeContext(
  user: RobinhoodUser,
  symbol: string | null,
  requestedId: string | undefined,
  client: TseMarketClient,
  instrumentKind: "STOCK" | "BOND" | "FUTURES" = "STOCK",
) {
  const state = await readState(user.id);
  const active = activePortfolios(state);
  const portfolioId = requestedId ?? state.selectedPortfolioId;
  const selected = active.find((portfolio) => portfolio.id === portfolioId) ?? null;
  const [security, marketStatus, quotes] = await Promise.all([
    symbol ? client.getSecurity(symbol, instrumentKind) : Promise.resolve(null),
    client.getMarketStatus(),
    fetchQuotes(active, client),
  ]);
  const portfolios = active.map((portfolio) => {
    const summary = summaryFor(state, portfolio, user.id, quotes);
    const holding = symbol && instrumentKind !== "FUTURES"
      ? portfolio.holdings.find((row) => row.symbol === symbol && row.instrumentKind === instrumentKind)
      : null;
    return { ...summary, buyingPower: summary.buyingPower ?? 0, holdingQuantity: holding?.quantity ?? 0 };
  });
  return {
    mode: client.mode,
    paperTradingEnabled: true,
    marketStatus,
    portfolios,
    selectedPortfolio: selected ? summaryFor(state, selected, user.id, quotes) : null,
    security,
    position: selected && symbol && instrumentKind !== "FUTURES"
      ? buildSnapshot(state, selected, quotes).holdings.find((holding) => holding.symbol === symbol
        && (holding.instrumentKind ?? "STOCK") === instrumentKind) ?? null
      : null,
    buyingPower: selected ? summaryFor(state, selected, user.id, quotes).buyingPower ?? 0 : 0,
    instrumentKind,
    cryptoAsset: null,
    cryptoHolding: null,
    walletPublicId: null,
  };
}

export async function createPaperPortfolio(user: RobinhoodUser, input: { name: string }) {
  const name = input.name.trim();
  if (!name || name.length > 32) throw new Error("Enter a portfolio name between 1 and 32 characters.");
  const now = new Date().toISOString();
  return updateState(user.id, (state) => {
    const portfolio: PaperPortfolio = { id: `paper_${crypto.randomUUID()}`, name, status: "active", isDefault: false, createdAt: now, cashCents: 0, capitalCents: 0, holdings: [] };
    state.portfolios.push(portfolio);
    state.selectedPortfolioId = portfolio.id;
    return { value: summaryBase(portfolio, user.id, { cashBalance: 0, totalValue: 0, valuationAvailable: true }) };
  });
}

export async function renamePaperPortfolio(user: RobinhoodUser, portfolioId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 32) throw new Error("Enter a portfolio name between 1 and 32 characters.");
  return updateState(user.id, (state) => {
    const portfolio = getPortfolio(state, portfolioId);
    portfolio.name = trimmed;
    return { value: summaryBase(portfolio, user.id, { cashBalance: money(portfolio.cashCents), totalValue: money(portfolio.cashCents), valuationAvailable: portfolio.holdings.length === 0 }) };
  });
}

export async function archivePaperPortfolio(user: RobinhoodUser, portfolioId: string) {
  return updateState(user.id, (state) => {
    const portfolio = getPortfolio(state, portfolioId);
    if (activePortfolios(state).length <= 1) throw new Error("Keep at least one paper portfolio active.");
    if (portfolio.cashCents !== 0 || portfolio.holdings.length || state.orders.some((order) => order.portfolioId === portfolioId && order.status === "open")) {
      throw new Error("Move its cash, sell its holdings, and cancel its open orders before archiving this portfolio.");
    }
    portfolio.status = "archived";
    portfolio.isDefault = false;
    if (state.selectedPortfolioId === portfolioId) state.selectedPortfolioId = activePortfolios(state)[0]!.id;
    return { value: summaryBase(portfolio, user.id, { cashBalance: 0, totalValue: 0, valuationAvailable: true }) };
  });
}

export async function selectPaperPortfolio(user: RobinhoodUser, portfolioId: string, client: TseMarketClient) {
  await updateState(user.id, (state) => { getPortfolio(state, portfolioId); state.selectedPortfolioId = portfolioId; return { value: undefined }; });
  const state = await readState(user.id);
  const portfolio = getPortfolio(state, portfolioId);
  const quotes = await fetchQuotes([portfolio], client);
  return summaryFor(state, portfolio, user.id, quotes);
}

export async function getPaperCashManagementState(user: RobinhoodUser, requestedPortfolioId?: string | null) {
  const state = await readState(user.id);
  const portfolioId = requestedPortfolioId ? getPortfolio(state, requestedPortfolioId).id : state.selectedPortfolioId;
  const portfolio = getPortfolio(state, portfolioId);
  return {
    minecraftVerified: false,
    minecraftUsername: null,
    verificationAt: null,
    depositConnectionConfigured: false,
    portfolioId,
    availableCashCents: Math.max(0, portfolio.cashCents - reservedCashCents(state, portfolioId)),
    depositInstruction: null,
    pendingWithdrawalRequests: [],
  };
}

export async function transferPaperCashBetweenPortfolios(user: RobinhoodUser, input: { fromPortfolioId: string; toPortfolioId: string; amount: string }) {
  const normalized = input.amount.trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) throw new Error("Enter a valid amount of at least $0.01.");
  const [whole, fraction = ""] = normalized.split(".");
  const amountCents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Enter a valid amount of at least $0.01.");
  if (input.fromPortfolioId === input.toPortfolioId) throw new Error("Choose two different portfolios.");
  return updateState(user.id, (state) => {
    const from = getPortfolio(state, input.fromPortfolioId);
    const to = getPortfolio(state, input.toPortfolioId);
    const available = from.cashCents - reservedCashCents(state, from.id);
    if (amountCents > available) throw new Error("That amount is greater than the available cash in the source portfolio.");
    from.cashCents -= amountCents;
    to.cashCents += amountCents;
    from.capitalCents -= amountCents;
    to.capitalCents += amountCents;
    const occurredAt = new Date().toISOString();
    const transferId = `paper_transfer_${crypto.randomUUID()}`;
    appendActivity(state, { id: `${transferId}_out`, portfolioId: from.id, kind: "adjustment", occurredAt, amount: -money(amountCents), symbol: null, quantity: null, price: null, orderId: null, description: `Paper cash transfer to ${to.name}`, cashAfter: money(from.cashCents) });
    appendActivity(state, { id: `${transferId}_in`, portfolioId: to.id, kind: "adjustment", occurredAt, amount: money(amountCents), symbol: null, quantity: null, price: null, orderId: null, description: `Paper cash transfer from ${from.name}`, cashAfter: money(to.cashCents) });
    return { value: { id: transferId, amountCents, fromPortfolioId: from.id, fromPortfolioName: from.name, toPortfolioId: to.id, toPortfolioName: to.name } };
  });
}

export async function getPaperCashFlow(user: RobinhoodUser, requestedPortfolioId?: string | null) {
  const state = await readState(user.id);
  const portfolioId = requestedPortfolioId ? getPortfolio(state, requestedPortfolioId).id : null;
  return state.activity.filter((row) => row.kind === "adjustment" && row.description.startsWith("Paper cash transfer") && (!portfolioId || row.portfolioId === portfolioId)).map((row) => ({
    id: row.id,
    kind: "transfer" as const,
    occurredAt: row.occurredAt,
    amountCents: Math.abs(cents(row.amount)),
    status: null,
    transferDirection: row.amount >= 0 ? "in" as const : "out" as const,
    description: row.description,
  }));
}

export async function getPaperPortfolioSummaries(user: RobinhoodUser, client: TseMarketClient) {
  const state = await readState(user.id);
  const active = activePortfolios(state);
  const quotes = await fetchQuotes(active, client);
  return active.map((portfolio) => summaryFor(state, portfolio, user.id, quotes));
}
