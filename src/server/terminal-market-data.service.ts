import type {
  PortfolioSnapshot,
  SecuritySummary,
  TerminalPortfolioSummary,
  TseMarketClient,
  WatchlistItem,
} from "@/lib/terminal/types";

export async function valueLocalPortfolio(
  portfolio: PortfolioSnapshot,
  client: TseMarketClient,
): Promise<PortfolioSnapshot> {
  const quotes = await Promise.all(portfolio.holdings.map((holding) => client.getQuote(
    holding.symbol,
    holding.instrumentKind === "BOND" ? "BOND" : "STOCK",
  )));
  const allQuoted = quotes.every((quote) => quote != null);
  if (!allQuoted) {
    return {
      ...portfolio,
      holdings: portfolio.holdings.map((holding) => ({
        ...holding,
        lastPrice: null,
        marketValue: null,
        totalReturn: null,
        totalReturnPercent: null,
        dayReturn: null,
        dayReturnPercent: null,
        weightPercent: null,
        sparkline: [],
      })),
      valuationAvailable: false,
      equityValue: null,
      totalValue: portfolio.cashBalance,
      dayChange: null,
      dayChangePercent: null,
      totalReturn: null,
      totalReturnPercent: null,
      unrealizedReturn: null,
      unrealizedReturnPercent: null,
    };
  }

  const marketValues = portfolio.holdings.map((holding, index) => {
    const quote = quotes[index] as SecuritySummary;
    const marketValue = Number((holding.quantity * quote.lastPrice).toFixed(2));
    const costBasis = Number((holding.quantity * holding.averageCost).toFixed(2));
    const totalReturn = Number((marketValue - costBasis).toFixed(2));
    const dayReturn = Number((holding.quantity * quote.dayChange).toFixed(2));
    return {
      ...holding,
      name: quote.name,
      lastPrice: quote.lastPrice,
      marketValue,
      totalReturn,
      totalReturnPercent: costBasis > 0 ? (totalReturn / costBasis) * 100 : 0,
      dayReturn,
      dayReturnPercent: quote.dayChangePercent,
      sparkline: quote.sparkline,
    };
  });
  const equityValue = Number(marketValues.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0).toFixed(2));
  const totalValue = Number((portfolio.cashBalance + equityValue).toFixed(2));
  const dayChange = Number(marketValues.reduce((sum, holding) => sum + (holding.dayReturn ?? 0), 0).toFixed(2));
  const totalReturn = Number(marketValues.reduce((sum, holding) => sum + (holding.totalReturn ?? 0), 0).toFixed(2));
  const totalCostBasis = marketValues.reduce((sum, holding) => sum + holding.quantity * holding.averageCost, 0);

  return {
    ...portfolio,
    holdings: marketValues.map((holding) => ({
      ...holding,
      weightPercent: totalValue > 0 ? (Number(holding.marketValue ?? 0) / totalValue) * 100 : 0,
    })),
    valuationAvailable: true,
    equityValue,
    totalValue,
    dayChange,
    dayChangePercent: totalValue - dayChange > 0 ? (dayChange / (totalValue - dayChange)) * 100 : 0,
    totalReturn,
    totalReturnPercent: totalCostBasis > 0 ? (totalReturn / totalCostBasis) * 100 : 0,
    unrealizedReturn: totalReturn,
    unrealizedReturnPercent: totalCostBasis > 0 ? (totalReturn / totalCostBasis) * 100 : 0,
  };
}

export async function valuePortfolioSummary(
  summary: TerminalPortfolioSummary,
  client: TseMarketClient,
): Promise<TerminalPortfolioSummary> {
  const { getLocalPortfolioSnapshot } = await import("@/lib/terminal/terminal-local.service");
  const snapshot = await getLocalPortfolioSnapshot(summary.id);
  const valued = await valueLocalPortfolio(snapshot, client);
  return {
    ...summary,
    totalValue: valued.totalValue,
    dayChange: valued.dayChange,
    dayChangePercent: valued.dayChangePercent,
    valuationAvailable: valued.valuationAvailable,
    cashBalance: valued.cashBalance,
    buyingPower: valued.buyingPower,
  };
}

export async function quoteWatchlistItems(
  items: WatchlistItem[],
  client: TseMarketClient,
): Promise<WatchlistItem[]> {
  return Promise.all(items.map(async (item) => {
    const quote = await client.getQuote(item.symbol, item.instrumentKind === "BOND" ? "BOND" : "STOCK");
    return quote
      ? {
          ...item,
          name: quote.name,
          lastPrice: quote.lastPrice,
          dayChange: quote.dayChange,
          dayChangePercent: quote.dayChangePercent,
          sparkline: quote.sparkline,
          tradingStatus: quote.tradingStatus,
          quoteAvailable: true,
        }
      : {
          ...item,
          lastPrice: null,
          dayChange: null,
          dayChangePercent: null,
          sparkline: [],
          tradingStatus: "unavailable" as const,
          quoteAvailable: false,
        };
  }));
}
