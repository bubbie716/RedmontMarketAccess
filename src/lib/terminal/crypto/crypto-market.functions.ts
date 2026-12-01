/**
 * Server functions for Redmont Market Access crypto market reads and unified instrument search.
 * UI Lab branches to demonstration fixtures — production uses PostgreSQL read service.
 */
import { createServerFn } from "@tanstack/react-start";
import type { CryptoChartRange } from "./crypto-market-read.service";
import {
  TERMINAL_PUBLIC_CRYPTO_ENABLED,
  TERMINAL_PUBLIC_CRYPTO_UNAVAILABLE_MESSAGE,
} from "./crypto-public-access";

async function requireTerminalUser() {
  const { isUiLabMode, getUiLabUserIfEnabled } = await import("@/lib/auth/ui-lab");
  if (isUiLabMode()) {
    const labUser = getUiLabUserIfEnabled();
    if (labUser) return labUser;
  }
  const { requireAuth } = await import("@/server/auth.service");
  return requireAuth();
}

async function isUiLab(): Promise<boolean> {
  const { isUiLabMode } = await import("@/lib/auth/ui-lab");
  return isUiLabMode();
}

export type TerminalInstrumentSearchResult = {
  symbol: string;
  name: string;
  instrumentKind: "STOCK" | "CRYPTO";
  lastPrice: number | null;
  tradingStatus: string;
};

export const fetchTerminalCryptoMarkets = createServerFn({ method: "GET" })
  .validator((input?: { scenario?: string; heldSymbols?: string[] }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return { available: false, assets: [], demonstration: false as const };
    }

    if (await isUiLab()) {
      const { listUiLabCryptoAssets } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      const assets = listUiLabCryptoAssets({ userKey: user.id, scenario: data.scenario });
      return {
        available: assets.length > 0,
        assets,
        demonstration: true as const,
      };
    }

    try {
      const { listVisibleCryptoAssets } = await import(
        "@/lib/terminal/crypto/crypto-market-read.service"
      );
      const assets = await listVisibleCryptoAssets({
        heldSymbols: data.heldSymbols,
      });
      return {
        available: assets.length > 0,
        assets,
        demonstration: false as const,
      };
    } catch {
      return {
        available: false,
        assets: [],
        demonstration: false as const,
      };
    }
  });

export const fetchTerminalCryptoAsset = createServerFn({ method: "GET" })
  .validator((input: { symbol: string; portfolioId?: string; scenario?: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return {
        demonstration: false as const,
        asset: null,
        portfolio: null,
        holding: null,
      };
    }
    const symbol = data.symbol.trim().toUpperCase();

    if (await isUiLab()) {
      const { getUiLabCryptoDetail, getUiLabPortfolioCrypto } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      const asset = getUiLabCryptoDetail({
        symbol,
        userKey: user.id,
        scenario: data.scenario,
      });
      const portfolio =
        data.portfolioId != null
          ? getUiLabPortfolioCrypto({
              portfolioId: data.portfolioId,
              userKey: user.id,
              scenario: data.scenario,
            })
          : null;
      const holding =
        portfolio?.balances.find((b) => b.symbol === symbol) ?? null;
      return {
        demonstration: true as const,
        asset,
        portfolio,
        holding,
      };
    }

    try {
      const {
        getCryptoAssetDetail,
        getPortfolioCryptoSummary,
      } = await import("@/lib/terminal/crypto/crypto-market-read.service");

      let held = false;
      if (data.portfolioId) {
        const summary = await getPortfolioCryptoSummary(data.portfolioId);
        held = summary.balances.some(
          (b) => b.symbol === symbol && Number.parseFloat(b.quantity) > 0,
        );
      }

      const asset = await getCryptoAssetDetail(symbol, { held });
      const portfolio =
        data.portfolioId != null
          ? await getPortfolioCryptoSummary(data.portfolioId)
          : null;
      const holding = portfolio?.balances.find((b) => b.symbol === symbol) ?? null;

      return {
        demonstration: false as const,
        asset,
        portfolio,
        holding,
      };
    } catch {
      return {
        demonstration: false as const,
        asset: null,
        portfolio: null,
        holding: null,
      };
    }
  });

export const fetchTerminalCryptoHistory = createServerFn({ method: "GET" })
  .validator((input: { symbol: string; range: CryptoChartRange; scenario?: string }) => input)
  .handler(async ({ data }) => {
    await requireTerminalUser();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return {
        demonstration: false as const,
        points: [],
        limitedHistory: true,
        noTradesYet: true,
      };
    }
    const symbol = data.symbol.trim().toUpperCase();

    if (await isUiLab()) {
      const { getUiLabCryptoHistory } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      return {
        demonstration: true as const,
        ...getUiLabCryptoHistory({ symbol, range: data.range }),
      };
    }

    try {
      const { getCryptoPriceHistory } = await import(
        "@/lib/terminal/crypto/crypto-market-read.service"
      );
      const history = await getCryptoPriceHistory(symbol, data.range);
      return {
        demonstration: false as const,
        ...history,
      };
    } catch {
      return {
        demonstration: false as const,
        points: [],
        limitedHistory: true,
        noTradesYet: true,
      };
    }
  });

export const fetchTerminalPortfolioCrypto = createServerFn({ method: "GET" })
  .validator((input: { portfolioId: string; scenario?: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return { demonstration: false as const, summary: null, orders: [], forbidden: false as const };
    }

    if (await isUiLab()) {
      const { getUiLabPortfolioCrypto } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      return {
        demonstration: true as const,
        summary: getUiLabPortfolioCrypto({
          portfolioId: data.portfolioId,
          userKey: user.id,
          scenario: data.scenario,
        }),
      };
    }

    try {
      const { getTerminalPortfolioForUser } = await import(
        "@/lib/terminal/terminal-portfolio.service"
      );
      const portfolio = await getTerminalPortfolioForUser(user, data.portfolioId);
      if (!portfolio) {
        return {
          demonstration: false as const,
          summary: null,
          forbidden: true as const,
        };
      }

      const { getPortfolioCryptoSummary, getPortfolioCryptoOrders } = await import(
        "@/lib/terminal/crypto/crypto-market-read.service"
      );
      const [summary, orders] = await Promise.all([
        getPortfolioCryptoSummary(data.portfolioId),
        getPortfolioCryptoOrders(data.portfolioId, 20).catch(() => []),
      ]);

      return {
        demonstration: false as const,
        summary,
        orders,
        forbidden: false as const,
      };
    } catch {
      return {
        demonstration: false as const,
        summary: null,
        orders: [],
        forbidden: false as const,
      };
    }
  });

export const searchTerminalInstruments = createServerFn({ method: "GET" })
  .validator((input: { q: string; scenario?: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireTerminalUser();

    if (await isUiLab()) {
      const { getUiLabDemonstrationClient } = await import(
        "@/lib/terminal/ui-lab/ui-lab-demonstration-tse-client"
      );
      const client = getUiLabDemonstrationClient(user.id);
      const stocks = await client.listSecurities(data.q);

      const stockResults: TerminalInstrumentSearchResult[] = stocks.map((s) => ({
        symbol: s.symbol,
        name: s.name,
        instrumentKind: "STOCK" as const,
        lastPrice: s.lastPrice,
        tradingStatus: s.tradingStatus,
      }));

      return {
        demonstration: true as const,
        results: stockResults.slice(0, 20),
      };
    }

    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const client = getTseClient({ userId: user.id });
    const stocks = await client.listSecurities(data.q);

    const stockResults: TerminalInstrumentSearchResult[] = stocks.map((s) => ({
      symbol: s.symbol,
      name: s.name,
      instrumentKind: "STOCK" as const,
      lastPrice: s.lastPrice,
      tradingStatus: s.tradingStatus,
    }));

    return {
      demonstration: false as const,
      results: stockResults.slice(0, 20),
    };
  });

const CRYPTO_CHART_RANGES = ["1D", "1W", "1M", "3M", "1Y", "ALL"] as const;

/**
 * Security-detail page payload for crypto instruments.
 * Loads portfolio picker data the same way stock security does (without requiring a TSE security).
 */
export const fetchTerminalCryptoSecurityPage = createServerFn({ method: "GET" })
  .validator((input: { symbol: string; portfolioId?: string; scenario?: string }) => input)
  .handler(async ({ data }) => {
    await requireTerminalUser();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      throw new Error(TERMINAL_PUBLIC_CRYPTO_UNAVAILABLE_MESSAGE);
    }
    const user = await requireTerminalUser();
    const symbol = data.symbol.trim().toUpperCase();
    const scenario = data.scenario;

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
      const {
        getUiLabCryptoDetail,
        getUiLabPortfolioCrypto,
        getUiLabCryptoHistory,
      } = await import("@/lib/terminal/ui-lab/ui-lab-crypto-fixtures");

      const client = getUiLabDemonstrationClient(user.id);
      const listed = listUiLabTerminalPortfolios(user);
      const portfolioId = resolveUiLabTerminalPortfolioId(user, data.portfolioId);
      const asset = getUiLabCryptoDetail({ symbol, userKey: user.id, scenario });
      const watchlist = await client.getWatchlist();
      const onWatchlist = watchlist.some((w) => w.symbol === symbol);
      if (!asset) {
        return {
          kind: "crypto" as const,
          demonstration: true as const,
          mode: client.mode,
          asset: null,
          historyByRange: Object.fromEntries(
            CRYPTO_CHART_RANGES.map((range) => [range, [] as { t: number; v: number }[]]),
          ) as unknown as Record<(typeof CRYPTO_CHART_RANGES)[number], { t: number; v: number }[]>,
          holding: null,
          walletPublicId: null,
          buyingPower: 0,
          portfolios: listed.map((p) => ({ ...p, buyingPower: 0, holdingQuantity: 0 })),
          selectedPortfolio: null,
          onWatchlist,
        };
      }

      const historyByRange = Object.fromEntries(
        CRYPTO_CHART_RANGES.map((range) => {
          const history = getUiLabCryptoHistory({ symbol, range });
          return [
            range,
            history.points.map((p) => ({ t: p.t, v: Number.parseFloat(p.price) })),
          ];
        }),
      ) as Record<(typeof CRYPTO_CHART_RANGES)[number], { t: number; v: number }[]>;

      const portfolios = await Promise.all(
        listed.map(async (portfolio) => {
          try {
            const [snapshot, cryptoSummary] = await Promise.all([
              client.getPortfolio(portfolio.id),
              Promise.resolve(
                getUiLabPortfolioCrypto({
                  portfolioId: portfolio.id,
                  userKey: user.id,
                  scenario,
                }),
              ),
            ]);
            const balance = cryptoSummary.balances.find((b) => b.symbol === symbol);
            return {
              ...portfolio,
              totalValue: snapshot.totalValue,
              dayChange: snapshot.dayChange,
              dayChangePercent: snapshot.dayChangePercent,
              valuationAvailable: true,
              cashBalance: snapshot.cashBalance,
              buyingPower: snapshot.buyingPower,
              holdingQuantity: balance ? Number.parseFloat(balance.quantity) : 0,
            };
          } catch {
            return { ...portfolio, buyingPower: 0, holdingQuantity: 0 };
          }
        }),
      );

      if (!portfolioId) {
        return {
          kind: "crypto" as const,
          demonstration: true as const,
          mode: client.mode,
          asset,
          historyByRange,
          holding: null,
          walletPublicId: null,
          buyingPower: 0,
          portfolios,
          selectedPortfolio: null,
          onWatchlist,
        };
      }

      rememberUiLabSelectedPortfolio(user, portfolioId);
      const selectedPortfolio = getUiLabTerminalPortfolio(user, portfolioId);
      const [snapshot, cryptoSummary] = await Promise.all([
        client.getPortfolio(portfolioId),
        Promise.resolve(
          getUiLabPortfolioCrypto({
            portfolioId,
            userKey: user.id,
            scenario,
          }),
        ),
      ]);
      const holding = cryptoSummary.balances.find((b) => b.symbol === symbol) ?? null;

      return {
        kind: "crypto" as const,
        demonstration: true as const,
        mode: client.mode,
        asset,
        historyByRange,
        holding,
        walletPublicId: cryptoSummary.hasWallet ? cryptoSummary.walletPublicId : null,
        buyingPower: snapshot.buyingPower,
        portfolios: portfolios.map((row) =>
          row.id === portfolioId
            ? {
                ...row,
                buyingPower: snapshot.buyingPower,
                cashBalance: snapshot.cashBalance,
                holdingQuantity: holding ? Number.parseFloat(holding.quantity) : 0,
              }
            : row,
        ),
        selectedPortfolio,
        onWatchlist,
      };
    }

    const {
      listAccessibleTerminalPortfolios,
      resolveTerminalPortfolioId,
      rememberSelectedTerminalPortfolio,
      getTerminalPortfolioForUser,
    } = await import("@/lib/terminal/terminal-portfolio.service");
    const { getLocalPortfolioSnapshot, isSymbolOnWatchlist } = await import(
      "@/lib/terminal/terminal-local.service"
    );
    const { getTseClient } = await import("@/lib/terminal/tse-client");
    const {
      getCryptoAssetDetail,
      getPortfolioCryptoSummary,
      getCryptoPriceHistory,
    } = await import("@/lib/terminal/crypto/crypto-market-read.service");
    const [{ getTerminalAccountSwitcherContext }, { isPaperTradingEnabled }] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
    ]);
    const businessAccountId = isPaperTradingEnabled()
      ? null
      : (await getTerminalAccountSwitcherContext(user)).activeBusinessAccountId;

    try {
      const client = getTseClient({ userId: user.id });
      const listed = await listAccessibleTerminalPortfolios(user);
      const portfolioId = await resolveTerminalPortfolioId(user, data.portfolioId);
      const onWatchlist = await isSymbolOnWatchlist(user.id, symbol, businessAccountId);

      let held = false;
      if (portfolioId) {
        const summary = await getPortfolioCryptoSummary(portfolioId);
        held = summary.balances.some(
          (b) => b.symbol === symbol && Number.parseFloat(b.quantity) > 0,
        );
      }

      const asset = await getCryptoAssetDetail(symbol, { held });
      const historyByRange = Object.fromEntries(
        await Promise.all(
          CRYPTO_CHART_RANGES.map(async (range) => {
            try {
              const history = await getCryptoPriceHistory(symbol, range);
              return [
                range,
                history.points.map((p) => ({ t: p.t, v: Number.parseFloat(p.price) })),
              ];
            } catch {
              return [range, [] as { t: number; v: number }[]];
            }
          }),
        ),
      ) as Record<(typeof CRYPTO_CHART_RANGES)[number], { t: number; v: number }[]>;

      const portfolios = listed.map((portfolio) => ({
        ...portfolio,
        buyingPower: portfolio.cashBalance ?? 0,
        holdingQuantity: 0,
      }));

      if (!asset) {
        return {
          kind: "crypto" as const,
          demonstration: false as const,
          mode: client.mode,
          asset: null,
          historyByRange,
          holding: null,
          walletPublicId: null,
          buyingPower: 0,
          portfolios,
          selectedPortfolio: null,
          onWatchlist,
        };
      }

      if (!portfolioId) {
        return {
          kind: "crypto" as const,
          demonstration: false as const,
          mode: client.mode,
          asset,
          historyByRange,
          holding: null,
          walletPublicId: null,
          buyingPower: 0,
          portfolios,
          selectedPortfolio: null,
          onWatchlist,
        };
      }

      await rememberSelectedTerminalPortfolio(user, portfolioId);
      const [selectedPortfolio, portfolio, cryptoSummary] = await Promise.all([
        getTerminalPortfolioForUser(user, portfolioId),
        getLocalPortfolioSnapshot(portfolioId),
        getPortfolioCryptoSummary(portfolioId),
      ]);
      const holding = cryptoSummary.balances.find((b) => b.symbol === symbol) ?? null;

      return {
        kind: "crypto" as const,
        demonstration: false as const,
        mode: client.mode,
        asset,
        historyByRange,
        holding,
        walletPublicId: cryptoSummary.hasWallet ? cryptoSummary.walletPublicId : null,
        buyingPower: portfolio.buyingPower,
        portfolios: portfolios.map((row) =>
          row.id === portfolioId
            ? {
                ...row,
                buyingPower: portfolio.buyingPower,
                cashBalance: portfolio.cashBalance,
                holdingQuantity: holding ? Number.parseFloat(holding.quantity) : 0,
              }
            : row,
        ),
        selectedPortfolio,
        onWatchlist,
      };
    } catch {
      const { getTseClient } = await import("@/lib/terminal/tse-client");
      const client = getTseClient({ userId: user.id });
      return {
        kind: "crypto" as const,
        demonstration: false as const,
        mode: client.mode,
        asset: null,
        historyByRange: Object.fromEntries(
          CRYPTO_CHART_RANGES.map((range) => [range, [] as { t: number; v: number }[]]),
        ) as Record<(typeof CRYPTO_CHART_RANGES)[number], { t: number; v: number }[]>,
        holding: null,
        walletPublicId: null,
        buyingPower: 0,
        portfolios: [],
        selectedPortfolio: null,
        onWatchlist: false,
      };
    }
  });
