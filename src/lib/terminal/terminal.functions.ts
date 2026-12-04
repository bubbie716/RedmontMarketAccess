import { createServerFn } from "@tanstack/react-start";
import type { RobinhoodUser } from "@/lib/auth/types";
import type {
  FuturesContractSummary,
  FuturesMarketRow,
  OrderPreviewInput,
  OrderRecord,
  PortfolioActivityRecord,
  TerminalInstrumentKind,
  TerminalPortfolioSummary,
  TseClient,
  WatchlistItem,
} from "@/lib/terminal/types";
import type { CreateTerminalPortfolioInput } from "@/lib/terminal/terminal-portfolio.service";
import { emptyHomeDashboard } from "@/lib/terminal/unavailable-tse-client";
import { isTerminalCryptoSymbol } from "@/lib/terminal/crypto/crypto-symbols";

function isPublicCryptoOrder(order: Pick<OrderRecord, "instrumentKind" | "executionVenue">) {
  return order.instrumentKind === "CRYPTO" || order.executionVenue === "ROBINHOOD_CRYPTO";
}

function isPublicCryptoActivity(
  activity: Pick<PortfolioActivityRecord, "symbol" | "description">,
) {
  return (
    (activity.symbol != null && isTerminalCryptoSymbol(activity.symbol)) ||
    /crypto|wallet assigned|\b(?:RMFC|NVA|VLT)\b/i.test(activity.description)
  );
}

function isPublicCryptoWatchlistItem(item: Pick<WatchlistItem, "symbol" | "instrumentKind">) {
  return item.instrumentKind === "CRYPTO" || isTerminalCryptoSymbol(item.symbol);
}

async function requireTerminalUser(options: { allowTermsPending?: boolean } = {}) {
  const { isUiLabMode, getUiLabUserIfEnabled } = await import("@/lib/auth/ui-lab");
  if (isUiLabMode()) {
    const labUser = getUiLabUserIfEnabled();
    if (labUser) return labUser;
  }
  const { requireAuth, requireAuthenticatedUser } = await import("@/server/auth.service");
  return options.allowTermsPending ? requireAuthenticatedUser() : requireAuth();
}

async function isUiLab(): Promise<boolean> {
  const { isUiLabMode } = await import("@/lib/auth/ui-lab");
  return isUiLabMode();
}

async function isPaperTradingMode(): Promise<boolean> {
  const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
  return isPaperTradingEnabled();
}

async function withFuturesMarketQuotes(
  client: Pick<TseClient, "getQuote">,
  contracts: FuturesContractSummary[],
): Promise<FuturesMarketRow[]> {
  return Promise.all(contracts.map(async (contract) => {
    const quote = await client.getQuote(contract.symbol, "FUTURES").catch(() => null);
    return {
      ...contract,
      currentPrice: quote?.lastPrice ?? null,
      dayChange: quote?.dayChange ?? null,
      dayChangePercent: quote?.dayChangePercent ?? null,
    };
  }));
}

async function getCurrentTerminalWatchlistBusinessAccountId(
  user: RobinhoodUser,
): Promise<string | null> {
  if (await isPaperTradingMode()) return null;
  const { getTerminalAccountSwitcherContext } = await import(
    "@/lib/terminal/terminal-portfolio.service"
  );
  return (await getTerminalAccountSwitcherContext(user)).activeBusinessAccountId;
}

async function recordTerminalOrderAudit(input: {
  user: { id: string; discordId: string };
  order: OrderPreviewInput;
  action: string;
  description: string;
  outcome: "SUCCEEDED" | "FAILED" | "PENDING";
  entityId?: string;
  reason?: string;
  orderId?: string;
  status?: string;
}): Promise<void> {
  try {
    const { writeAuditLog } = await import("@/server/audit.service");
    const instrumentKind = input.order.instrumentKind === "FUTURES"
      ? "FUTURES"
      : input.order.instrumentKind === "BOND" ? "BOND" : "STOCK";
    await writeAuditLog({
      actorUserId: input.user.id,
      actorDiscordId: input.user.discordId,
      targetUserId: input.user.id,
      action: input.action,
      entityType: "USER",
      entityId: input.entityId,
      description: instrumentKind === "BOND"
        ? input.description.replace(/\border\b/, "bond order")
        : instrumentKind === "FUTURES"
          ? input.description.replace(/\border\b/, "futures order")
          : input.description,
      metadata: {
        source: "CUSTOMER_APP",
        severity: input.outcome === "SUCCEEDED" ? "action" : "warning",
        outcome: input.outcome,
        portfolioId: input.order.portfolioId,
        orderId: input.orderId ?? input.entityId ?? null,
        symbol: input.order.symbol.trim().toUpperCase(),
        instrumentKind,
        side: input.order.side,
        quantity: input.order.quantity,
        orderType: input.order.type,
        status: input.status ?? null,
        ...(input.reason ? { reason: input.reason.slice(0, 300) } : {}),
      },
    });
  } catch (error) {
    console.error("[audit] stock order event could not be recorded", error);
  }
}

function auditErrorReason(error: unknown): string {
  return error instanceof Error ? error.message : "The order could not be completed.";
}

export const fetchTerminalHome = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireTerminalUser({ allowTermsPending: true });

  const paperTradingEnabled = await isPaperTradingMode();

  if (await isUiLab()) {
    const { listUiLabTerminalPortfolios } = await import(
      "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
    );
    const { getUiLabDemonstrationClient } = await import(
      "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
    );
    const portfolios = listUiLabTerminalPortfolios(user);
    const client = getUiLabDemonstrationClient(user.id);
    const dashboard = await client.getHomeDashboard(portfolios);
    dashboard.watchlistPreview = dashboard.watchlistPreview.filter(
      (item) => !isPublicCryptoWatchlistItem(item),
    );
    dashboard.recentOrders = dashboard.recentOrders.filter((order) => !isPublicCryptoOrder(order));
    return {
      mode: client.mode,
      dashboard,
      recentCashActivity: [],
      pendingWithdrawalRequests: [],
      userDisplayName: user.minecraftUsername || user.discordUsername,
      persistence: "ui_lab" as const,
      paperTradingEnabled,
    };
  }

  const { getTermsAcceptanceStatus } = await import("@/server/terms-acceptance.service");
  if ((await getTermsAcceptanceStatus(user.id)).required) {
    return {
      mode: "unavailable" as const,
      dashboard: emptyHomeDashboard(),
      recentCashActivity: [],
      pendingWithdrawalRequests: [],
      userDisplayName: user.minecraftUsername || user.discordUsername,
      persistence: "database" as const,
      paperTradingEnabled,
    };
  }

  if (paperTradingEnabled) {
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const { getPaperHome } = await import("@/server/terminal-paper-trading.service");
    return getPaperHome(user, getTseClient({ userId: user.id }));
  }

  const { listAccessibleTerminalPortfolios, TerminalPersistenceUnavailableError } = await import(
    "@/lib/terminal/terminal-portfolio.service"
  );
  const { getTseClient } = await import("@/lib/terminal/tse-client");
  const {
    listLocalWatchlistItems,
    listLocalOrdersForPortfolios,
    getLocalPortfolioSnapshot,
  } = await import("@/lib/terminal/terminal-local.service");
  const { valueLocalPortfolio, quoteWatchlistItems } = await import(
    "@/server/terminal-market-data.service"
  );
  const { addPortfolioHistory } = await import("@/server/terminal-portfolio-history.service");
  const { getHomeCashManagementOverview } = await import(
    "@/server/terminal-cash-management.service"
  );
  const businessAccountId = await getCurrentTerminalWatchlistBusinessAccountId(user);

  try {
    const portfolios = await listAccessibleTerminalPortfolios(user);
    const client = getTseClient({ userId: user.id });
    const portfolioIds = portfolios.map((portfolio) => portfolio.id);
    const { syncTerminalStockOrders } = await import("@/server/terminal-stock-order.service");
    await syncTerminalStockOrders(portfolioIds, client);
    const [marketStatus, securities, rawWatchlist, rawOrders, cashOverview] = await Promise.all([
      client.getMarketStatus(),
      client.listSecurities(),
      listLocalWatchlistItems(user.id, businessAccountId),
      listLocalOrdersForPortfolios(portfolioIds),
      getHomeCashManagementOverview(user.id, portfolioIds),
    ]);
    const watchlistPreview = await quoteWatchlistItems(rawWatchlist
      .filter((item) => !isPublicCryptoWatchlistItem(item))
      .slice(0, 5), client);
    const recentOrders = rawOrders.filter((order) => !isPublicCryptoOrder(order));
    const valuedPortfolios = await Promise.all(portfolios.map(async (portfolio) => {
      const snapshot = await getLocalPortfolioSnapshot(portfolio.id);
      const valued = await valueLocalPortfolio(snapshot, client);
      const withDailyHistory = await addPortfolioHistory(valued, client, { ranges: ["1D"] });
      return {
        ...portfolio,
        totalValue: withDailyHistory.totalValue,
        dayChange: withDailyHistory.dayChange,
        dayChangePercent: withDailyHistory.dayChangePercent,
        valuationAvailable: withDailyHistory.valuationAvailable,
        cashBalance: withDailyHistory.cashBalance,
        buyingPower: withDailyHistory.buyingPower,
      };
    }));

    const combinedValue = valuedPortfolios.reduce(
      (total, portfolio) => total + (portfolio.totalValue ?? portfolio.cashBalance ?? 0),
      0,
    );
    let combinedDayChange: number | null = null;
    for (const portfolio of valuedPortfolios) {
      if (portfolio.dayChange == null) continue;
      combinedDayChange = (combinedDayChange ?? 0) + portfolio.dayChange;
    }
    const priorCombined =
      combinedDayChange != null ? combinedValue - combinedDayChange : null;
    const combinedDayChangePercent =
      combinedDayChange == null
        ? null
        : priorCombined != null && Math.abs(priorCombined) > 0.005
          ? (combinedDayChange / Math.abs(priorCombined)) * 100
          : 0;
    const tradableSecurities = securities.filter((security) => security.tradingStatus !== "halted");

    return {
      mode: client.mode,
      dashboard: {
        marketStatus,
        marketDataAvailable: securities.length > 0,
        combinedValue,
        combinedDayChange,
        combinedDayChangePercent,
        portfolios: valuedPortfolios,
        watchlistPreview,
        movers: {
          gainers: [...tradableSecurities].sort((a, b) => b.dayChangePercent - a.dayChangePercent).slice(0, 5),
          losers: [...tradableSecurities].sort((a, b) => a.dayChangePercent - b.dayChangePercent).slice(0, 5),
        },
        recentOrders: recentOrders.slice(0, 8),
      },
      ...cashOverview,
      userDisplayName: user.minecraftUsername || user.discordUsername,
      persistence: "database" as const,
      paperTradingEnabled,
    };
  } catch (error) {
    if (error instanceof TerminalPersistenceUnavailableError) {
      const client = (await import("@/lib/terminal/tse-client")).getTseClient({ userId: user.id });
      return {
        mode: client.mode,
        dashboard: emptyHomeDashboard(),
        recentCashActivity: [],
        pendingWithdrawalRequests: [],
        userDisplayName: user.minecraftUsername || user.discordUsername,
        persistence: "unavailable" as const,
        persistenceError: error.message,
        paperTradingEnabled,
      };
    }
    throw error;
  }
});

export const fetchTerminalMarkets = createServerFn({ method: "GET" })
  .validator((input?: string | {
    query?: string;
    asset?: "all" | "stocks" | "bonds" | "cfuts";
    instrumentKind?: "STOCK" | "BOND";
  }) => input)
  .handler(async ({ data }) => {
    const query = typeof data === "string" ? data : data?.query;
    const legacyKind = typeof data === "object" && data?.instrumentKind === "BOND" ? "BOND" : "STOCK";
    const asset = typeof data === "object" && data?.asset
      ? data.asset
      : legacyKind === "BOND" ? "bonds" : "stocks";
    const wantsStocks = asset === "all" || asset === "stocks";
    const wantsBonds = asset === "all" || asset === "bonds";
    const wantsFutures = asset === "all" || asset === "cfuts";
    const user = await requireTerminalUser();
    if (await isUiLab()) {
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const [stocks, bonds, cfuts, marketStatus] = await Promise.all([
        wantsStocks ? client.listSecurities(query, "STOCK") : Promise.resolve([]),
        wantsBonds ? client.listSecurities(query, "BOND") : Promise.resolve([]),
        wantsFutures && client.listFutures ? client.listFutures(query) : Promise.resolve([]),
        client.getMarketStatus(),
      ]);
      const futuresRows = await withFuturesMarketQuotes(client, cfuts);
      return {
        mode: client.mode,
        stocks: stocks.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
        bonds: bonds.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
        cfuts: futuresRows,
        marketStatus,
      };
    }
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const client = getTseClient({ userId: user.id });
    const [stocks, bonds, cfuts, marketStatus] = await Promise.all([
      wantsStocks ? client.listSecurities(query, "STOCK") : Promise.resolve([]),
      wantsBonds ? client.listSecurities(query, "BOND") : Promise.resolve([]),
      wantsFutures && client.listFutures ? client.listFutures(query) : Promise.resolve([]),
      client.getMarketStatus(),
    ]);
    const futuresRows = await withFuturesMarketQuotes(client, cfuts);
    return {
      mode: client.mode,
      stocks: stocks.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
      bonds: bonds.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
      cfuts: futuresRows,
      marketStatus,
    };
  });

export const fetchTerminalSecurity = createServerFn({ method: "GET" })
  .validator((input: { symbol: string; portfolioId?: string; instrumentKind?: "STOCK" | "BOND" | "FUTURES" }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    const symbol = data.symbol.toUpperCase();
    const instrumentKind = data.instrumentKind === "FUTURES"
      ? "FUTURES"
      : data.instrumentKind === "BOND" ? "BOND" : "STOCK";
    if (isTerminalCryptoSymbol(symbol)) throw new Error("NOT_FOUND");
    const ranges = ["1D", "1W", "1M", "3M", "1Y", "ALL"] as const;

    if (await isUiLab()) {
      const {
        listUiLabTerminalPortfolios,
        resolveUiLabTerminalPortfolioId,
        rememberUiLabSelectedPortfolio,
        getUiLabTerminalPortfolio,
      } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const listed = listUiLabTerminalPortfolios(user);
      const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
      const portfolios = await Promise.all(
        listed.map(async (portfolio) => {
          try {
            const snapshot = await client.getPortfolio(portfolio.id);
            const holding = snapshot.holdings.find((h) => h.symbol === symbol
              && (h.instrumentKind ?? "STOCK") === instrumentKind);
            return {
              ...portfolio,
              totalValue: snapshot.totalValue,
              dayChange: snapshot.dayChange,
              dayChangePercent: snapshot.dayChangePercent,
              valuationAvailable: true,
              cashBalance: snapshot.cashBalance,
              buyingPower: snapshot.buyingPower,
              holdingQuantity: holding?.quantity ?? 0,
            };
          } catch {
            return { ...portfolio, buyingPower: 0, holdingQuantity: 0 };
          }
        }),
      );

      if (!portfolioId) {
        const security = await client.getSecurity(symbol, instrumentKind);
        const historyByRange = Object.fromEntries(
          await Promise.all(
            ranges.map(async (range) => [range, await client.getPriceHistory(symbol, range, instrumentKind)]),
          ),
        ) as Record<(typeof ranges)[number], Awaited<ReturnType<typeof client.getPriceHistory>>>;
        return {
          mode: client.mode,
          security,
          historyByRange,
          position: null,
          onWatchlist: false,
          buyingPower: 0,
          marketStatus: await client.getMarketStatus(),
          portfolios,
          selectedPortfolio: null,
        };
      }
      rememberUiLabSelectedPortfolio(user, portfolioId);
      const selectedPortfolio = getUiLabTerminalPortfolio(user, portfolioId);
      const [security, portfolio, watchlist, marketStatus, ...histories] = await Promise.all([
        client.getSecurity(symbol, instrumentKind),
        client.getPortfolio(portfolioId),
        client.getWatchlist(),
        client.getMarketStatus(),
        ...ranges.map((range) => client.getPriceHistory(symbol, range, instrumentKind)),
      ]);
      const historyByRange = Object.fromEntries(
        ranges.map((range, index) => [range, histories[index] ?? []]),
      ) as Record<(typeof ranges)[number], Awaited<ReturnType<typeof client.getPriceHistory>>>;
      return {
        mode: client.mode,
        security,
        historyByRange,
        position: portfolio.holdings.find((h) => h.symbol === symbol
          && (h.instrumentKind ?? "STOCK") === instrumentKind) ?? null,
        onWatchlist: instrumentKind === "STOCK" && watchlist.some((w) => w.symbol === symbol),
        buyingPower: portfolio.buyingPower,
        marketStatus,
        portfolios,
        selectedPortfolio,
      };
    }

    if (await isPaperTradingMode()) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { getPaperSecurityContext } = await import("@/server/terminal-paper-trading.service");
      if (instrumentKind === "FUTURES") {
        const client = getTseClient({ userId: user.id });
        const [security, ...histories] = await Promise.all([
          client.getSecurity(symbol, "FUTURES"),
          ...ranges.map((range) => client.getPriceHistory(symbol, range, "FUTURES")),
        ]);
        return {
          mode: client.mode,
          security,
          historyByRange: Object.fromEntries(ranges.map((range, index) => [range, histories[index] ?? []])),
          position: null,
          onWatchlist: false,
          buyingPower: 0,
          marketStatus: await client.getMarketStatus(),
          portfolios: [],
          selectedPortfolio: null,
          paperTradingEnabled: true,
        };
      }
      return getPaperSecurityContext(
        user,
        symbol,
        instrumentKind,
        data.portfolioId,
        getTseClient({ userId: user.id }),
        ranges,
      );
    }

    const businessAccountId = await getCurrentTerminalWatchlistBusinessAccountId(user);

    const {
      listAccessibleTerminalPortfolios,
      resolveTerminalPortfolioId,
      rememberSelectedTerminalPortfolio,
      getTerminalPortfolioForUser,
    } = await import("@/lib/terminal/terminal-portfolio.service");
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const {
      getLocalPortfolioSnapshot,
      listLocalWatchlistItems,
    } = await import("@/lib/terminal/terminal-local.service");
    const { valueLocalPortfolio } = await import("@/server/terminal-market-data.service");

    const client = getTseClient({ userId: user.id });
    const listed = await listAccessibleTerminalPortfolios(user);
    const { syncTerminalStockOrders } = await import("@/server/terminal-stock-order.service");
    await syncTerminalStockOrders(listed.map((portfolio) => portfolio.id), client);
    const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
    const portfolioData = await Promise.all(listed.map(async (portfolio) => {
      const snapshot = await getLocalPortfolioSnapshot(portfolio.id);
      const valued = await valueLocalPortfolio(snapshot, client);
      const holding = valued.holdings.find((row) => row.symbol === symbol
        && (row.instrumentKind ?? "STOCK") === instrumentKind);
      return {
        portfolio,
        snapshot: valued,
        summary: {
          ...portfolio,
          totalValue: valued.totalValue,
          dayChange: valued.dayChange,
          dayChangePercent: valued.dayChangePercent,
          valuationAvailable: valued.valuationAvailable,
          cashBalance: valued.cashBalance,
          buyingPower: valued.buyingPower,
          holdingQuantity: holding?.quantity ?? 0,
        },
      };
    }));
    const portfolioById = new Map(portfolioData.map((row) => [row.portfolio.id, row]));
    const portfolios = portfolioData.map((row) => row.summary);

    const security = await client.getSecurity(symbol, instrumentKind);
    const historyByRange = Object.fromEntries(
      await Promise.all(ranges.map(async (range) => [range, await client.getPriceHistory(symbol, range, instrumentKind)])),
    ) as Record<(typeof ranges)[number], Awaited<ReturnType<typeof client.getPriceHistory>>>;
    const marketStatus = await client.getMarketStatus();
    const watchlist = await listLocalWatchlistItems(user.id, businessAccountId);

    if (!portfolioId) {
      return {
        mode: client.mode,
        security,
        historyByRange,
        position: null,
        onWatchlist: instrumentKind === "STOCK" && watchlist.some((w) => w.symbol === symbol),
        buyingPower: 0,
        marketStatus,
        portfolios,
        selectedPortfolio: null,
      };
    }

    await rememberSelectedTerminalPortfolio(user, portfolioId);
    const selectedPortfolio = await getTerminalPortfolioForUser(user, portfolioId);
    const portfolio = portfolioById.get(portfolioId)?.snapshot ?? await getLocalPortfolioSnapshot(portfolioId);
    const position = portfolio.holdings.find((h) => h.symbol === symbol
      && (h.instrumentKind ?? "STOCK") === instrumentKind) ?? null;
    return {
      mode: client.mode,
      security,
      historyByRange,
      position,
      onWatchlist: instrumentKind === "STOCK" && watchlist.some((w) => w.symbol === symbol),
      buyingPower: portfolio.buyingPower,
      marketStatus,
      portfolios: portfolios.map((row) =>
        row.id === portfolioId
          ? {
              ...row,
              buyingPower: portfolio.buyingPower,
              holdingQuantity: position?.quantity ?? 0,
              cashBalance: portfolio.cashBalance,
            }
          : row,
      ),
      selectedPortfolio,
    };
  });

export const fetchTerminalSecurityLiveQuote = createServerFn({ method: "GET" })
  .validator((input: { symbol: string; instrumentKind?: "STOCK" | "BOND" | "FUTURES" }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    const symbol = data.symbol.trim().toUpperCase();
    const instrumentKind = data.instrumentKind === "FUTURES"
      ? "FUTURES"
      : data.instrumentKind === "BOND" ? "BOND" : "STOCK";
    if (!/^[A-Z0-9._-]{1,32}$/.test(symbol) || isTerminalCryptoSymbol(symbol)) {
      throw new Error("NOT_FOUND");
    }

    if (await isUiLab()) {
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      return client.getQuote(symbol, instrumentKind);
    }

    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const client = getTseClient({ userId: user.id });
    if (client.mode !== "live") return null;
    return client.getQuote(symbol, instrumentKind);
  });

export const fetchTerminalPortfolio = createServerFn({ method: "GET" })
  .validator((input?: { portfolioId?: string }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();

    if (await isUiLab()) {
      const {
        listUiLabTerminalPortfolios,
        resolveUiLabTerminalPortfolioId,
        rememberUiLabSelectedPortfolio,
        getUiLabTerminalPortfolio,
      } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const portfolios = listUiLabTerminalPortfolios(user);

      if (data.portfolioId && !portfolios.some((p) => p.id === data.portfolioId)) {
        return {
          mode: client.mode,
          portfolios,
          selectedPortfolio: null,
          portfolio: null,
          crypto: null,
          orders: [],
          activity: [],
          portfolioUnavailable: true as const,
        };
      }

      const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
      if (!portfolioId) {
        return {
          mode: client.mode,
          portfolios,
          selectedPortfolio: null,
          portfolio: null,
          crypto: null,
          orders: [],
          activity: [],
          portfolioUnavailable: false as const,
        };
      }
      rememberUiLabSelectedPortfolio(user, portfolioId);
      const selectedPortfolio = getUiLabTerminalPortfolio(user, portfolioId);
      const [portfolio, orders, activity] = await Promise.all([
        client.getPortfolio(portfolioId),
        client.listOrders(portfolioId),
        client.listPortfolioActivity(portfolioId),
      ]);
      return {
        mode: client.mode,
        portfolios,
        selectedPortfolio,
        portfolio,
        crypto: null,
        orders: orders.filter((order) => !isPublicCryptoOrder(order)),
        activity: activity.filter((row) => !isPublicCryptoActivity(row)),
        portfolioUnavailable: false as const,
      };
    }

    if (await isPaperTradingMode()) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { getPaperPortfolioPage } = await import("@/server/terminal-paper-trading.service");
      return getPaperPortfolioPage(user, data.portfolioId, getTseClient({ userId: user.id }));
    }

    const {
      listAccessibleTerminalPortfolios,
      resolveTerminalPortfolioId,
      rememberSelectedTerminalPortfolio,
      getTerminalPortfolioForUser,
    } = await import("@/lib/terminal/terminal-portfolio.service");
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const {
      getLocalPortfolioSnapshot,
      listLocalOrders,
      listLocalPortfolioActivity,
    } = await import("@/lib/terminal/terminal-local.service");
    const { valueLocalPortfolio } = await import("@/server/terminal-market-data.service");
    const { addPortfolioHistory } = await import("@/server/terminal-portfolio-history.service");

    const client = getTseClient({ userId: user.id });
    const portfolios = await listAccessibleTerminalPortfolios(user);

    if (data.portfolioId && !portfolios.some((portfolio) => portfolio.id === data.portfolioId)) {
      return {
        mode: client.mode,
        portfolios,
        selectedPortfolio: null,
        portfolio: null,
        crypto: null,
        orders: [],
        activity: [],
        portfolioUnavailable: true as const,
      };
    }

    const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
    if (!portfolioId) {
      return {
        mode: client.mode,
        portfolios,
        selectedPortfolio: null,
        portfolio: null,
        crypto: null,
        orders: [],
        activity: [],
        portfolioUnavailable: false as const,
      };
    }

    await rememberSelectedTerminalPortfolio(user, portfolioId);
    const selectedPortfolio = await getTerminalPortfolioForUser(user, portfolioId);
    const { syncTerminalStockOrders } = await import("@/server/terminal-stock-order.service");
    await syncTerminalStockOrders([portfolioId], client);
    const [portfolio, orders, activity] = await Promise.all([
      getLocalPortfolioSnapshot(portfolioId),
      listLocalOrders(portfolioId),
      listLocalPortfolioActivity(portfolioId),
    ]);
    const valuedPortfolio = await valueLocalPortfolio(portfolio, client);
    const portfolioWithHistory = await addPortfolioHistory(valuedPortfolio, client);
    const selectedPortfolioWithValue = {
      ...selectedPortfolio,
      totalValue: portfolioWithHistory.totalValue,
      dayChange: portfolioWithHistory.dayChange,
      dayChangePercent: portfolioWithHistory.dayChangePercent,
      valuationAvailable: portfolioWithHistory.valuationAvailable,
      cashBalance: portfolioWithHistory.cashBalance,
      buyingPower: portfolioWithHistory.buyingPower,
    };
    return {
      mode: client.mode,
      portfolios,
      selectedPortfolio: selectedPortfolioWithValue,
      portfolio: portfolioWithHistory,
      crypto: null,
      orders: orders.filter((order) => !isPublicCryptoOrder(order)),
      activity: activity.filter((row) => !isPublicCryptoActivity(row)),
      portfolioUnavailable: false as const,
    };
  });

export const fetchTerminalWatchlist = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireTerminalUser();
  if (await isUiLab()) {
    const { getUiLabDemonstrationClient } = await import(
      "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
    );
    const client = getUiLabDemonstrationClient(user.id);
    const [watchlist, securities] = await Promise.all([
      client.getWatchlist(),
      client.listSecurities(),
    ]);
    return {
      mode: client.mode,
      watchlist: watchlist.filter((item) => !isPublicCryptoWatchlistItem(item)),
      securities: securities.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
    };
  }
  const businessAccountId = await getCurrentTerminalWatchlistBusinessAccountId(user);
  const { getTseClient } = await import("@/lib/terminal/tse-client");
  const { listLocalWatchlistItems } = await import("@/lib/terminal/terminal-local.service");
  const { quoteWatchlistItems } = await import("@/server/terminal-market-data.service");
  const client = getTseClient({ userId: user.id });
  const [rawWatchlist, securities] = await Promise.all([
    listLocalWatchlistItems(user.id, businessAccountId),
    client.listSecurities(),
  ]);
  return {
    mode: client.mode,
    watchlist: await quoteWatchlistItems(
      rawWatchlist.filter((item) => !isPublicCryptoWatchlistItem(item)),
      client,
    ),
    securities: securities.filter((row) => !isTerminalCryptoSymbol(row.symbol)),
  };
});

export const addTerminalWatchlistSymbol = createServerFn({ method: "POST" })
  .validator((symbol: string) => symbol)
  .handler(async ({ data: symbol }) => {
    const user = await requireTerminalUser();
    const normalized = symbol.trim().toUpperCase();
    if (isTerminalCryptoSymbol(normalized)) {
      throw new Error("Crypto symbols cannot be added to the customer watchlist.");
    }
    if (await isUiLab()) {
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      return getUiLabDemonstrationClient(user.id).addToWatchlist(normalized);
    }
    const businessAccountId = await getCurrentTerminalWatchlistBusinessAccountId(user);
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const { addLocalWatchlistSymbol } = await import("@/lib/terminal/terminal-local.service");
    const client = getTseClient({ userId: user.id });

    const security = await client.getSecurity(normalized);
    if (!security) {
      throw new Error("Cannot add watchlist symbols until the market directory is available");
    }
    return addLocalWatchlistSymbol(user.id, normalized, { validated: true }, businessAccountId);
  });

export const removeTerminalWatchlistSymbol = createServerFn({ method: "POST" })
  .validator(
    (input: string | { symbol: string; instrumentKind?: TerminalInstrumentKind }) => input,
  )
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    const symbol = typeof data === "string" ? data : data.symbol;
    const instrumentKind = typeof data === "string" ? "STOCK" : data.instrumentKind ?? "STOCK";
    if (await isUiLab()) {
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      return getUiLabDemonstrationClient(user.id).removeFromWatchlist(symbol);
    }
    const businessAccountId = await getCurrentTerminalWatchlistBusinessAccountId(user);
    const { removeLocalWatchlistSymbol } = await import("@/lib/terminal/terminal-local.service");
    return removeLocalWatchlistSymbol(user.id, symbol, businessAccountId, instrumentKind);
  });

export const fetchTerminalOrders = createServerFn({ method: "GET" })
  .validator((input?: { portfolioId?: string }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();

    if (await isUiLab()) {
      const {
        listUiLabTerminalPortfolios,
        resolveUiLabTerminalPortfolioId,
        rememberUiLabSelectedPortfolio,
        getUiLabTerminalPortfolio,
      } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const portfolios = listUiLabTerminalPortfolios(user);
      const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
      if (!portfolioId) {
        return { mode: client.mode, orders: [], portfolios, selectedPortfolio: null };
      }
      rememberUiLabSelectedPortfolio(user, portfolioId);
      return {
        mode: client.mode,
        orders: (await client.listOrders(portfolioId)).filter(
          (order) => !isPublicCryptoOrder(order),
        ),
        portfolios,
        selectedPortfolio: getUiLabTerminalPortfolio(user, portfolioId),
      };
    }

    if (await isPaperTradingMode()) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { getPaperOrdersPage } = await import("@/server/terminal-paper-trading.service");
      return getPaperOrdersPage(user, data.portfolioId, getTseClient({ userId: user.id }));
    }

    const {
      listAccessibleTerminalPortfolios,
      resolveTerminalPortfolioId,
      rememberSelectedTerminalPortfolio,
      getTerminalPortfolioForUser,
    } = await import("@/lib/terminal/terminal-portfolio.service");
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const { listLocalOrders } = await import("@/lib/terminal/terminal-local.service");
    const client = getTseClient({ userId: user.id });
    const portfolios = await listAccessibleTerminalPortfolios(user);
    const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
    if (!portfolioId) {
      return { mode: client.mode, orders: [], portfolios, selectedPortfolio: null };
    }
    await rememberSelectedTerminalPortfolio(user, portfolioId);
    const selectedPortfolio = await getTerminalPortfolioForUser(user, portfolioId);
    const { syncTerminalStockOrders } = await import("@/server/terminal-stock-order.service");
    await syncTerminalStockOrders([portfolioId], client);
    return {
      mode: client.mode,
      orders: (await listLocalOrders(portfolioId)).filter(
        (order) => !isPublicCryptoOrder(order),
      ),
      portfolios,
      selectedPortfolio,
    };
  });

export const previewTerminalOrder = createServerFn({ method: "POST" })
  .validator((input: OrderPreviewInput) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (data.instrumentKind === "CRYPTO" || isTerminalCryptoSymbol(data.symbol.trim().toUpperCase())) {
      throw new Error("This symbol is not available for trading.");
    }
    const order = {
      ...data,
      instrumentKind: data.instrumentKind === "FUTURES"
        ? "FUTURES" as const
        : data.instrumentKind === "BOND" ? "BOND" as const : "STOCK" as const,
    };
    if (!data.portfolioId?.trim()) {
      return {
        ok: false,
        portfolioId: "",
        symbol: data.symbol,
        side: data.side,
        type: data.type,
        quantity: data.quantity,
        limitPrice: data.limitPrice ?? null,
        estimatedValue: 0,
        estimatedPlatformFee: 0,
        estimatedMarketFee: 0,
        estimatedFees: 0,
        buyingPowerAfter: null,
        holdingsAfter: null,
        warnings: [],
        errors: ["Portfolio is required"],
      };
    }

    if (await isPaperTradingMode()) {
      if (order.instrumentKind === "FUTURES") {
        return {
          ok: false,
          portfolioId: order.portfolioId,
          symbol: order.symbol,
          side: order.side,
          type: order.type,
          quantity: order.quantity,
          limitPrice: order.limitPrice ?? null,
          estimatedValue: 0,
          estimatedPlatformFee: 0,
          estimatedMarketFee: 0,
          estimatedFees: 0,
          buyingPowerAfter: null,
          holdingsAfter: null,
          warnings: [],
          errors: ["CFUT trading is not available while paper trading is enabled."],
        };
      }
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { previewPaperOrder } = await import("@/server/terminal-paper-trading.service");
      return previewPaperOrder(user, order, getTseClient({ userId: user.id }));
    }

    if (await isUiLab()) {
      const { getUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      const { assertCanTradePortfolio } = await import("@/lib/terminal/terminal-portfolio.service");
      const portfolio = getUiLabTerminalPortfolio(user, data.portfolioId);
      assertCanTradePortfolio(user, portfolio);
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      return getUiLabDemonstrationClient(user.id).previewOrder(order);
    }

    const { getTerminalPortfolioForUser, assertCanTradePortfolio } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    const portfolio = await getTerminalPortfolioForUser(user, data.portfolioId);
    assertCanTradePortfolio(user, portfolio);
    // Prefer blocking before persistence while TSE is unavailable.
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    return getTseClient({ userId: user.id }).previewOrder(order);
  });

export const submitTerminalOrder = createServerFn({ method: "POST" })
  .validator((input: OrderPreviewInput) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (data.instrumentKind === "CRYPTO" || isTerminalCryptoSymbol(data.symbol.trim().toUpperCase())) {
      throw new Error("This symbol is not available for trading.");
    }
    const order = {
      ...data,
      instrumentKind: data.instrumentKind === "FUTURES"
        ? "FUTURES" as const
        : data.instrumentKind === "BOND" ? "BOND" as const : "STOCK" as const,
    };
    if (!data.portfolioId?.trim()) {
      const reason = "Portfolio is required";
      await recordTerminalOrderAudit({
        user,
        order,
        action: "TERMINAL_ORDER_REJECTED",
        description: `Rejected ${data.side} order for ${data.quantity} ${data.symbol}`,
        outcome: "FAILED",
        reason,
      });
      return {
        ok: false as const,
        errors: [reason],
        code: "portfolio_required" as const,
      };
    }

    if (await isPaperTradingMode()) {
      if (order.instrumentKind === "FUTURES") {
        return { ok: false as const, errors: ["CFUT trading is not available while paper trading is enabled."], code: "unavailable" as const };
      }
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { submitPaperOrder } = await import("@/server/terminal-paper-trading.service");
      return submitPaperOrder(user, order, getTseClient({ userId: user.id }));
    }

    if (await isUiLab()) {
      const { getUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      const { assertCanTradePortfolio } = await import("@/lib/terminal/terminal-portfolio.service");
      const portfolio = getUiLabTerminalPortfolio(user, data.portfolioId);
      assertCanTradePortfolio(user, portfolio);
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      return getUiLabDemonstrationClient(user.id).submitOrder(order);
    }

    try {
      const { assertRmaUserMutationAllowed } = await import(
        "@/server/terminal-mutation-guard.service"
      );
      await assertRmaUserMutationAllowed(user.id, "trade");

      const { getTerminalPortfolioForUser, assertCanTradePortfolio } = await import(
        "@/lib/terminal/terminal-portfolio.service"
      );
      const portfolio = await getTerminalPortfolioForUser(user, data.portfolioId);
      assertCanTradePortfolio(user, portfolio);
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const client = getTseClient({ userId: user.id });
      const { submitTerminalStockOrder } = await import("@/server/terminal-stock-order.service");
      const result = await submitTerminalStockOrder({ userId: user.id, order, client });
      if (!result.ok || result.order.status === "rejected") {
        const pending = !result.ok && result.code === "pending_reconciliation";
        const reason = result.ok
          ? result.order.rejectReason ?? "The market rejected this order."
          : result.errors.join(" ");
        await recordTerminalOrderAudit({
          user,
          order: data,
          action: pending ? "TERMINAL_ORDER_SUBMISSION_UNCERTAIN" : "TERMINAL_ORDER_REJECTED",
          description: pending
            ? `Held ${data.side} order for ${data.quantity} ${data.symbol} for reconciliation`
            : `Rejected ${data.side} order for ${data.quantity} ${data.symbol}`,
          outcome: pending ? "PENDING" : "FAILED",
          entityId: result.ok ? result.order.id : data.clientKey ?? undefined,
          reason,
          status: result.ok ? result.order.status : pending ? "pending_reconciliation" : undefined,
        });
        return result;
      }

      await recordTerminalOrderAudit({
        user,
        order: data,
        action: "TERMINAL_ORDER_PLACED",
        description: `Placed ${data.side} order for ${result.order.quantity} ${result.order.symbol}`,
        outcome: "SUCCEEDED",
        entityId: result.order.id,
        orderId: result.order.id,
        status: result.order.status,
      });
      return result;
    } catch (error) {
      await recordTerminalOrderAudit({
        user,
        order: data,
        action: "TERMINAL_ORDER_REJECTED",
        description: `Rejected ${data.side} order for ${data.quantity} ${data.symbol}`,
        outcome: "FAILED",
        reason: auditErrorReason(error),
      });
      throw error;
    }
  });

export const cancelTerminalOrder = createServerFn({ method: "POST" })
  .validator((input: { portfolioId: string; orderId: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();

    if (await isPaperTradingMode()) {
      const { cancelPaperOrder } = await import("@/server/terminal-paper-trading.service");
      return cancelPaperOrder(user, data.portfolioId, data.orderId);
    }

    if (await isUiLab()) {
      const { getUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      const { assertCanTradePortfolio } = await import("@/lib/terminal/terminal-portfolio.service");
      const portfolio = getUiLabTerminalPortfolio(user, data.portfolioId);
      assertCanTradePortfolio(user, portfolio);
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      return getUiLabDemonstrationClient(user.id).cancelOrder(data.portfolioId, data.orderId);
    }

    const orderInput: OrderPreviewInput = {
      portfolioId: data.portfolioId,
      symbol: "",
      side: "buy",
      type: "market",
      quantity: 0,
    };
    try {
      const { getTerminalPortfolioForUser, assertCanTradePortfolio } = await import(
        "@/lib/terminal/terminal-portfolio.service"
      );
      const portfolio = await getTerminalPortfolioForUser(user, data.portfolioId);
      assertCanTradePortfolio(user, portfolio);
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const client = getTseClient({ userId: user.id });
      const { cancelTerminalStockOrder } = await import("@/server/terminal-stock-order.service");
      const result = await cancelTerminalStockOrder({
        userId: user.id,
        portfolioId: data.portfolioId,
        orderId: data.orderId,
        client,
      });
      if (!result.ok) {
        await recordTerminalOrderAudit({
          user,
          order: orderInput,
          action: "TERMINAL_ORDER_CANCEL_REJECTED",
          description: `Order cancellation rejected for ${data.orderId}`,
          outcome: "FAILED",
          entityId: data.orderId,
          reason: result.errors.join(" "),
        });
        return result;
      }
      await recordTerminalOrderAudit({
        user,
        order: orderInput,
        action: "TERMINAL_ORDER_CANCELLED",
        description: `Cancelled ${result.order.side} order for ${result.order.quantity} ${result.order.symbol}`,
        outcome: "SUCCEEDED",
        entityId: result.order.id,
        orderId: result.order.id,
        status: result.order.status,
      });
      return result;
    } catch (error) {
      await recordTerminalOrderAudit({
        user,
        order: orderInput,
        action: "TERMINAL_ORDER_CANCEL_REJECTED",
        description: `Order cancellation rejected for ${data.orderId}`,
        outcome: "FAILED",
        entityId: data.orderId,
        reason: auditErrorReason(error),
      });
      throw error;
    }
  });

export const searchTerminalSymbols = createServerFn({ method: "GET" })
  .validator((query: string) => query)
  .handler(async ({ data: query }) => {
    const user = await requireTerminalUser();
    const client = await (async () => {
      if (await isUiLab()) {
        const { getUiLabDemonstrationClient } = await import(
          "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
        );
        return getUiLabDemonstrationClient(user.id);
      }
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      return getTseClient({ userId: user.id });
    })();
    const [stocks, bonds, futures] = await Promise.all([
      client.listSecurities(query, "STOCK"),
      client.listSecurities(query, "BOND"),
      client.listFutures?.(query) ?? Promise.resolve([]),
    ]);
    const futuresQuotes = await Promise.all(
      futures.map((future) => client.getQuote(future.symbol, "FUTURES")),
    );
    return [
      ...stocks.map((row) => ({
        ...row,
        tradingStatus: mapStockSearchStatus(row.tradingStatus),
        instrumentKind: "STOCK" as const,
      })),
      ...bonds.map((row) => ({ ...row, instrumentKind: "BOND" as const })),
      ...futuresQuotes.filter((row) => row != null),
    ]
      .filter((row) => !isTerminalCryptoSymbol(row.symbol))
      .sort((a, b) => a.symbol.localeCompare(b.symbol)
        || (a.instrumentKind ?? "STOCK").localeCompare(b.instrumentKind ?? "STOCK"));
  });

function mapStockSearchStatus(
  status: string,
): "trading" | "halted" | "delayed" | "unavailable" {
  if (status === "trading" || status === "halted" || status === "delayed" || status === "unavailable") {
    return status;
  }
  return "trading";
}

export const fetchQuickTradeContext = createServerFn({ method: "GET" })
  .validator((input?: { symbol?: string; portfolioId?: string; instrumentKind?: "STOCK" | "BOND" | "FUTURES" }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    const requestedSymbol = data.symbol?.trim() ? data.symbol.trim().toUpperCase() : null;
    if (requestedSymbol && isTerminalCryptoSymbol(requestedSymbol)) {
      throw new Error("This symbol is not available.");
    }
    const symbol = requestedSymbol;
    const instrumentKind = data.instrumentKind === "FUTURES"
      ? "FUTURES"
      : data.instrumentKind === "BOND" ? "BOND" : "STOCK";
    const paperTradingEnabled = await isPaperTradingMode();
    if (paperTradingEnabled && symbol && isTerminalCryptoSymbol(symbol)) {
      throw new Error("This symbol is not available for paper trading.");
    }
    const { LAUNCH_ASSET_SYMBOLS } = await import("@/lib/terminal/crypto/crypto-constants");
    const isCryptoSymbol =
      symbol != null && (LAUNCH_ASSET_SYMBOLS as readonly string[]).includes(symbol);

    if (isCryptoSymbol && symbol) {
      if (await isUiLab()) {
        const {
          listUiLabTerminalPortfolios,
          resolveUiLabTerminalPortfolioId,
          rememberUiLabSelectedPortfolio,
          getUiLabTerminalPortfolio,
        } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
        const { getUiLabDemonstrationClient } = await import(
          "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
        );
        const { getUiLabCryptoDetail, getUiLabPortfolioCrypto } = await import(
          "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
        );
        const client = getUiLabDemonstrationClient(user.id);
        const listed = listUiLabTerminalPortfolios(user);
        const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
        const marketStatus = await client.getMarketStatus();
        const cryptoAsset = getUiLabCryptoDetail({ symbol, userKey: user.id });
        const basePortfolios = listed.map((portfolio) => ({
          ...portfolio,
          buyingPower: 0,
          holdingQuantity: 0,
        }));

        if (!portfolioId) {
          return {
            mode: client.mode,
            marketStatus,
            portfolios: basePortfolios,
            selectedPortfolio: null,
            security: null,
            position: null,
            buyingPower: 0,
            instrumentKind: "CRYPTO" as const,
            cryptoAsset,
            cryptoHolding: null,
            walletPublicId: null,
          };
        }

        rememberUiLabSelectedPortfolio(user, portfolioId);
        const [selectedPortfolio, portfolio, cryptoSummary] = await Promise.all([
          Promise.resolve(getUiLabTerminalPortfolio(user, portfolioId)),
          client.getPortfolio(portfolioId),
          Promise.resolve(
            getUiLabPortfolioCrypto({ portfolioId, userKey: user.id }),
          ),
        ]);
        const cryptoHolding =
          cryptoSummary.balances.find((b) => b.symbol === symbol) ?? null;

        return {
          mode: client.mode,
          marketStatus,
          portfolios: basePortfolios.map((row) =>
            row.id === portfolioId
              ? {
                  ...row,
                  totalValue: portfolio.totalValue,
                  dayChange: portfolio.dayChange,
                  dayChangePercent: portfolio.dayChangePercent,
                  valuationAvailable: true,
                  cashBalance: portfolio.cashBalance,
                  buyingPower: portfolio.buyingPower,
                  holdingQuantity: cryptoHolding
                    ? Number.parseFloat(cryptoHolding.quantity)
                    : 0,
                }
              : row,
          ),
          selectedPortfolio,
          security: null,
          position: null,
          buyingPower: portfolio.buyingPower,
          instrumentKind: "CRYPTO" as const,
          cryptoAsset,
          cryptoHolding,
          walletPublicId: cryptoSummary.hasWallet ? cryptoSummary.walletPublicId : null,
        };
      }

      const {
        listAccessibleTerminalPortfolios,
        resolveTerminalPortfolioId,
        rememberSelectedTerminalPortfolio,
        getTerminalPortfolioForUser,
      } = await import("@/lib/terminal/terminal-portfolio.service");
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { getLocalPortfolioSnapshot } = await import("@/lib/terminal/terminal-local.service");
      const { getCryptoAssetDetail, getPortfolioCryptoSummary } = await import(
        "@/lib/terminal/crypto/crypto-market-read.service"
      );
      const client = getTseClient({ userId: user.id });
      const listed = await listAccessibleTerminalPortfolios(user);
      const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
      const marketStatus = await client.getMarketStatus();
      const basePortfolios = listed.map((portfolio) => ({
        ...portfolio,
        buyingPower: portfolio.cashBalance ?? 0,
        holdingQuantity: 0,
      }));

      let held = false;
      if (portfolioId) {
        try {
          const summary = await getPortfolioCryptoSummary(portfolioId);
          held = summary.balances.some(
            (b) => b.symbol === symbol && Number.parseFloat(b.quantity) > 0,
          );
        } catch {
          held = false;
        }
      }
      const cryptoAsset = await getCryptoAssetDetail(symbol, { held }).catch(() => null);

      if (!portfolioId) {
        return {
          mode: client.mode,
          marketStatus,
          portfolios: basePortfolios,
          selectedPortfolio: null,
          security: null,
          position: null,
          buyingPower: 0,
          instrumentKind: "CRYPTO" as const,
          cryptoAsset,
          cryptoHolding: null,
          walletPublicId: null,
        };
      }

      await rememberSelectedTerminalPortfolio(user, portfolioId);
      const [selectedPortfolio, portfolio, cryptoSummary] = await Promise.all([
        getTerminalPortfolioForUser(user, portfolioId),
        getLocalPortfolioSnapshot(portfolioId),
        getPortfolioCryptoSummary(portfolioId),
      ]);
      const cryptoHolding =
        cryptoSummary.balances.find((b) => b.symbol === symbol) ?? null;

      return {
        mode: client.mode,
        marketStatus,
        portfolios: basePortfolios.map((row) =>
          row.id === portfolioId
            ? {
                ...row,
                cashBalance: portfolio.cashBalance,
                buyingPower: portfolio.buyingPower,
                holdingQuantity: cryptoHolding
                  ? Number.parseFloat(cryptoHolding.quantity)
                  : 0,
              }
            : row,
        ),
        selectedPortfolio,
        security: null,
        position: null,
        buyingPower: portfolio.buyingPower,
        instrumentKind: "CRYPTO" as const,
        cryptoAsset,
        cryptoHolding,
        walletPublicId: cryptoSummary.hasWallet ? cryptoSummary.walletPublicId : null,
      };
    }

    if (paperTradingEnabled) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { getPaperQuickTradeContext } = await import("@/server/terminal-paper-trading.service");
      return getPaperQuickTradeContext(
        user,
        symbol,
        data.portfolioId,
        getTseClient({ userId: user.id }),
        instrumentKind,
      );
    }

    if (await isUiLab()) {
      const {
        listUiLabTerminalPortfolios,
        resolveUiLabTerminalPortfolioId,
        rememberUiLabSelectedPortfolio,
        getUiLabTerminalPortfolio,
      } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const listed = listUiLabTerminalPortfolios(user);
      const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
      const marketStatus = await client.getMarketStatus();
      const basePortfolios = listed.map((portfolio) => ({
        ...portfolio,
        buyingPower: 0,
        holdingQuantity: 0,
      }));
      if (!portfolioId) {
        return {
          mode: client.mode,
          marketStatus,
          portfolios: basePortfolios,
          selectedPortfolio: null,
          security: symbol ? await client.getSecurity(symbol, instrumentKind) : null,
          position: null,
          buyingPower: 0,
          instrumentKind,
          cryptoAsset: null,
          cryptoHolding: null,
          walletPublicId: null,
        };
      }
      rememberUiLabSelectedPortfolio(user, portfolioId);
      const [selectedPortfolio, security, portfolio] = await Promise.all([
        Promise.resolve(getUiLabTerminalPortfolio(user, portfolioId)),
        symbol ? client.getSecurity(symbol, instrumentKind) : Promise.resolve(null),
        client.getPortfolio(portfolioId),
      ]);
      const position =
        security && portfolio
          ? (portfolio.holdings.find((h) => h.symbol === security.symbol
            && (h.instrumentKind ?? "STOCK") === instrumentKind) ?? null)
          : null;
      return {
        mode: client.mode,
        marketStatus,
        portfolios: basePortfolios.map((row) =>
          row.id === portfolioId
            ? {
                ...row,
                totalValue: portfolio.totalValue,
                dayChange: portfolio.dayChange,
                dayChangePercent: portfolio.dayChangePercent,
                valuationAvailable: true,
                cashBalance: portfolio.cashBalance,
                buyingPower: portfolio.buyingPower,
                holdingQuantity: position?.quantity ?? 0,
              }
            : row,
        ),
        selectedPortfolio,
        security,
        position,
        buyingPower: portfolio.buyingPower,
        instrumentKind,
        cryptoAsset: null,
        cryptoHolding: null,
        walletPublicId: null,
      };
    }

    const {
      listAccessibleTerminalPortfolios,
      resolveTerminalPortfolioId,
      rememberSelectedTerminalPortfolio,
      getTerminalPortfolioForUser,
    } = await import("@/lib/terminal/terminal-portfolio.service");
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const { getLocalPortfolioSnapshot } = await import("@/lib/terminal/terminal-local.service");
    const client = getTseClient({ userId: user.id });
    const listed = await listAccessibleTerminalPortfolios(user);
    const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
    const marketStatus = await client.getMarketStatus();
    const basePortfolios = listed.map((portfolio) => ({
      ...portfolio,
      buyingPower: portfolio.cashBalance ?? 0,
      holdingQuantity: 0,
    }));

    if (!portfolioId) {
      return {
        mode: client.mode,
        marketStatus,
        portfolios: basePortfolios,
        selectedPortfolio: null,
        security: symbol ? await client.getSecurity(symbol, instrumentKind) : null,
        position: null,
        buyingPower: 0,
        instrumentKind,
        cryptoAsset: null,
        cryptoHolding: null,
        walletPublicId: null,
      };
    }

    await rememberSelectedTerminalPortfolio(user, portfolioId);
    const [selectedPortfolio, security, portfolio] = await Promise.all([
      getTerminalPortfolioForUser(user, portfolioId),
      symbol ? client.getSecurity(symbol, instrumentKind) : Promise.resolve(null),
      getLocalPortfolioSnapshot(portfolioId),
    ]);
    const position =
      security && portfolio
        ? (portfolio.holdings.find((h) => h.symbol === security.symbol
          && (h.instrumentKind ?? "STOCK") === instrumentKind) ?? null)
        : null;

    return {
      mode: client.mode,
      marketStatus,
      portfolios: basePortfolios.map((row) =>
        row.id === portfolioId
          ? {
              ...row,
              cashBalance: portfolio.cashBalance,
              buyingPower: portfolio.buyingPower,
              holdingQuantity: position?.quantity ?? 0,
            }
          : row,
      ),
      selectedPortfolio,
      security,
      position,
      buyingPower: portfolio.buyingPower,
      instrumentKind,
      cryptoAsset: null,
      cryptoHolding: null,
      walletPublicId: null,
    };
  });

export const createTerminalPortfolioFn = createServerFn({ method: "POST" })
  .validator((input: CreateTerminalPortfolioInput) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (await isPaperTradingMode()) {
      const { createPaperPortfolio } = await import("@/server/terminal-paper-trading.service");
      return createPaperPortfolio(user, data);
    }
    if (await isUiLab()) {
      const {
        createUiLabTerminalPortfolio,
        rememberUiLabSelectedPortfolio,
      } = await import("@/lib/terminal/ui-lab/ui-lab-terminal-portfolio");
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const created = createUiLabTerminalPortfolio(user, data);
      await getUiLabDemonstrationClient(user.id).ensurePortfolioMarketState(created.id, "empty");
      rememberUiLabSelectedPortfolio(user, created.id);
      return created;
    }
    const { createTerminalPortfolio, rememberSelectedTerminalPortfolio } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    const created = await createTerminalPortfolio(user, data);
    await rememberSelectedTerminalPortfolio(user, created.id);
    return created;
  });

export const renameTerminalPortfolioFn = createServerFn({ method: "POST" })
  .validator((input: { portfolioId: string; name: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (await isPaperTradingMode()) {
      const { renamePaperPortfolio } = await import("@/server/terminal-paper-trading.service");
      return renamePaperPortfolio(user, data.portfolioId, data.name);
    }
    if (await isUiLab()) {
      const { renameUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      return renameUiLabTerminalPortfolio(user, data.portfolioId, data.name);
    }
    const { renameTerminalPortfolio } = await import("@/lib/terminal/terminal-portfolio.service");
    return renameTerminalPortfolio(user, data.portfolioId, data.name);
  });

export const archiveTerminalPortfolioFn = createServerFn({ method: "POST" })
  .validator((portfolioId: string) => portfolioId)
  .handler(async ({ data: portfolioId }) => {
    const user = await requireTerminalUser();
    if (await isPaperTradingMode()) {
      const { archivePaperPortfolio } = await import("@/server/terminal-paper-trading.service");
      return archivePaperPortfolio(user, portfolioId);
    }
    if (await isUiLab()) {
      const { archiveUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      return archiveUiLabTerminalPortfolio(user, portfolioId);
    }
    const { archiveTerminalPortfolio } = await import("@/lib/terminal/terminal-portfolio.service");
    return archiveTerminalPortfolio(user, portfolioId);
  });

export const selectTerminalPortfolioFn = createServerFn({ method: "POST" })
  .validator((portfolioId: string) => portfolioId)
  .handler(async ({ data: portfolioId }) => {
    const user = await requireTerminalUser();
    if (await isPaperTradingMode()) {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const { selectPaperPortfolio } = await import("@/server/terminal-paper-trading.service");
      return selectPaperPortfolio(user, portfolioId, getTseClient({ userId: user.id }));
    }
    if (await isUiLab()) {
      const { rememberUiLabSelectedPortfolio, getUiLabTerminalPortfolio } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-portfolio"
      );
      rememberUiLabSelectedPortfolio(user, portfolioId);
      return getUiLabTerminalPortfolio(user, portfolioId);
    }
    const { rememberSelectedTerminalPortfolio, getTerminalPortfolioForUser } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    await rememberSelectedTerminalPortfolio(user, portfolioId);
    return getTerminalPortfolioForUser(user, portfolioId);
  });

/** Type helper for callers that still expect portfolio summaries. */
export type { TerminalPortfolioSummary };
