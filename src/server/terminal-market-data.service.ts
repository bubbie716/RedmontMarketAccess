import type {
  PortfolioSnapshot,
  SecuritySummary,
  TerminalPortfolioSummary,
  TseMarketClient,
  WatchlistItem,
} from "@/lib/terminal/types";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { tseTradingDayStart } from "@/lib/terminal/trading-hours";

type IntradayFillSummary = {
  buyQuantity: number;
  buyValue: number;
  sellQuantity: number;
  sellValue: number;
  fees: number;
};

function instrumentKey(symbol: string, instrumentKind: string): string {
  return `${instrumentKind}:${symbol.toUpperCase()}`;
}

function instrumentKindOf(value: string | null | undefined): "STOCK" | "BOND" | "FUTURES" {
  return value === "FUTURES" ? "FUTURES" : value === "BOND" ? "BOND" : "STOCK";
}

function emptyIntradayFillSummary(): IntradayFillSummary {
  return { buyQuantity: 0, buyValue: 0, sellQuantity: 0, sellValue: 0, fees: 0 };
}

function positionDayChange(
  currentQuantity: number,
  currentPrice: number,
  previousClose: number,
  fills: IntradayFillSummary,
  multiplier = 1,
): number | null {
  const openingQuantity = currentQuantity - fills.buyQuantity + fills.sellQuantity;

  return Number((
    currentQuantity * currentPrice * multiplier -
    openingQuantity * previousClose * multiplier -
    fills.buyValue * multiplier +
    fills.sellValue * multiplier -
    fills.fees
  ).toFixed(2));
}

export async function valueLocalPortfolio(
  portfolio: PortfolioSnapshot,
  client: TseMarketClient,
): Promise<PortfolioSnapshot> {
  const now = new Date();
  const sessionStart = tseTradingDayStart(now);
  const [
    fills,
    bondCashflows,
    lifetimeCoupons,
    lifetimeInvestedRows,
    sessionCashFlows,
    sessionPortfolioTransfers,
  ] = await Promise.all([
    prisma.terminalOrderFill.findMany({
      where: {
        executedAt: { gte: sessionStart, lte: now },
        order: {
          portfolioId: portfolio.portfolioId,
          executionVenue: "TSE",
          instrumentKind: { in: ["STOCK", "BOND", "FUTURES"] },
        },
      },
      select: {
        quantity: true,
        price: true,
        fee: true,
        order: { select: { symbol: true, instrumentKind: true, side: true, contractSize: true } },
      },
    }),
    prisma.terminalPortfolioActivity.findMany({
      where: {
        portfolioId: portfolio.portfolioId,
        kind: "DIVIDEND",
        occurredAt: { gte: sessionStart, lte: now },
        OR: [
          { description: { startsWith: "Bond coupon ·" } },
          { description: { startsWith: "Bond redemption ·" } },
        ],
      },
      select: { symbol: true, quantity: true, amount: true, description: true },
    }),
    prisma.terminalPortfolioActivity.groupBy({
      by: ["symbol"],
      where: {
        portfolioId: portfolio.portfolioId,
        kind: "DIVIDEND",
        description: { startsWith: "Bond coupon ·" },
        symbol: { not: null },
      },
      _sum: { amount: true },
    }),
    // Count futures notional when a fill opens exposure; closing fills don't
    // add to invested basis, while a reversal counts only its newly opened side.
    prisma.$queryRaw<Array<{
      symbol: string;
      instrumentKind: "STOCK" | "BOND" | "FUTURES";
      totalInvested: Prisma.Decimal;
    }>>`
      WITH ordered_fills AS (
        SELECT
          o."symbol",
          o."instrumentKind",
          o."side",
          COALESCE(o."contractSize", 1) AS "contractSize",
          f."quantity",
          f."price",
          f."fee",
          COALESCE(
            SUM(CASE WHEN o."side" = 'BUY' THEN f."quantity" ELSE -f."quantity" END)
              OVER (
                PARTITION BY o."instrumentKind", o."symbol"
                ORDER BY f."executedAt", f."createdAt", f."id"
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
              ),
            0
          ) AS "positionBefore"
        FROM "TerminalOrderFill" f
        INNER JOIN "TerminalOrder" o ON o."id" = f."orderId"
        WHERE o."portfolioId" = ${portfolio.portfolioId}
          AND o."executionVenue" = 'TSE'
          AND o."instrumentKind" IN ('STOCK', 'BOND', 'FUTURES')
      ), basis_fills AS (
        SELECT *,
          CASE
            WHEN "instrumentKind" = 'FUTURES' THEN
              "quantity" - CASE
                WHEN "positionBefore" * CASE WHEN "side" = 'BUY' THEN 1 ELSE -1 END < 0
                  THEN LEAST(ABS("positionBefore"), "quantity")
                ELSE 0
              END
            WHEN "side" = 'BUY' THEN "quantity"
            ELSE 0
          END AS "basisQuantity"
        FROM ordered_fills
      )
      SELECT "symbol", "instrumentKind",
        SUM(
          CASE WHEN "instrumentKind" = 'FUTURES'
            THEN "basisQuantity" * "price" * "contractSize"
              + "fee" * "basisQuantity" / NULLIF("quantity", 0)
            ELSE "basisQuantity" * "price"
              + "fee" * "basisQuantity" / NULLIF("quantity", 0)
          END
        ) AS "totalInvested"
      FROM basis_fills
      WHERE "basisQuantity" > 0
      GROUP BY "symbol", "instrumentKind"
    `,
    prisma.terminalPortfolioActivity.aggregate({
      where: {
        portfolioId: portfolio.portfolioId,
        kind: { in: ["CASH_DEPOSIT", "CASH_WITHDRAWAL"] },
        occurredAt: { gte: sessionStart, lte: now },
      },
      _sum: { amount: true },
    }),
    prisma.terminalCashLedgerEntry.aggregate({
      where: {
        portfolioId: portfolio.portfolioId,
        kind: "ADJUSTMENT",
        status: "POSTED",
        source: "customer_portfolio_transfer",
        createdAt: { gte: sessionStart, lte: now },
      },
      _sum: { amount: true },
    }),
  ]);

  const lifetimeInvested = new Map(
    lifetimeInvestedRows.map((row) => [
      instrumentKey(row.symbol, row.instrumentKind),
      Number(row.totalInvested),
    ]),
  );

  const lifetimeCouponIncome = new Map(
    lifetimeCoupons.flatMap((row) => row.symbol == null
      ? []
      : [[instrumentKey(row.symbol, "BOND"), Number(row._sum.amount ?? 0)] as const]),
  );
  const intradayCouponIncome = new Map<string, number>();
  const intradayFills = new Map<string, IntradayFillSummary>();
  for (const fill of fills) {
    const key = instrumentKey(fill.order.symbol, fill.order.instrumentKind);
    const summary = intradayFills.get(key) ?? emptyIntradayFillSummary();
    const quantity = Number(fill.quantity);
    const value = quantity * Number(fill.price);
    if (fill.order.side === "BUY") {
      summary.buyQuantity += quantity;
      summary.buyValue += value;
    } else {
      summary.sellQuantity += quantity;
      summary.sellValue += value;
    }
    summary.fees += Number(fill.fee);
    intradayFills.set(key, summary);
  }
  for (const cashflow of bondCashflows) {
    if (!cashflow.symbol) continue;
    const key = instrumentKey(cashflow.symbol, "BOND");
    if (cashflow.description.startsWith("Bond coupon ·")) {
      intradayCouponIncome.set(
        key,
        (intradayCouponIncome.get(key) ?? 0) + Number(cashflow.amount),
      );
      continue;
    }

    if (cashflow.description.startsWith("Bond redemption ·") && cashflow.quantity) {
      const summary = intradayFills.get(key) ?? emptyIntradayFillSummary();
      summary.sellQuantity += Number(cashflow.quantity);
      summary.sellValue += Number(cashflow.amount);
      intradayFills.set(key, summary);
    }
  }

  const instruments = new Map<string, { symbol: string; kind: "STOCK" | "BOND" | "FUTURES" }>();
  for (const holding of portfolio.holdings) {
    const kind = instrumentKindOf(holding.instrumentKind);
    instruments.set(instrumentKey(holding.symbol, kind), { symbol: holding.symbol, kind });
  }
  for (const fill of fills) {
    const kind = instrumentKindOf(fill.order.instrumentKind);
    instruments.set(instrumentKey(fill.order.symbol, kind), { symbol: fill.order.symbol, kind });
  }
  for (const cashflow of bondCashflows) {
    if (!cashflow.symbol || !cashflow.description.startsWith("Bond redemption ·")) continue;
    instruments.set(instrumentKey(cashflow.symbol, "BOND"), {
      symbol: cashflow.symbol,
      kind: "BOND",
    });
  }

  const quoteEntries = await Promise.all([...instruments].map(async ([key, instrument]) => [
    key,
    await client.getQuote(instrument.symbol, instrument.kind),
  ] as const));
  const quoteByInstrument = new Map(quoteEntries);
  const allHoldingsQuoted = portfolio.holdings.every((holding) =>
    quoteByInstrument.get(instrumentKey(
      holding.symbol,
      instrumentKindOf(holding.instrumentKind),
    )) != null,
  );
  const allIntradayInstrumentsQuoted = [...intradayFills.keys()].every((key) =>
    quoteByInstrument.get(key) != null,
  );

  if (!allHoldingsQuoted) {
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

  const marketValues = portfolio.holdings.map((holding) => {
    const kind = instrumentKindOf(holding.instrumentKind);
    const key = instrumentKey(holding.symbol, kind);
    const quote = quoteByInstrument.get(key) as SecuritySummary;
    const multiplier = kind === "FUTURES" ? holding.contractSize ?? 1 : 1;
    const marketValue = kind === "FUTURES"
      ? Number((holding.quantity * (quote.lastPrice - holding.averageCost) * multiplier).toFixed(2))
      : Number((holding.quantity * quote.lastPrice).toFixed(2));
    const costBasis = kind === "FUTURES"
      ? Number((Math.abs(holding.quantity) * holding.averageCost * multiplier).toFixed(2))
      : Number((holding.quantity * holding.averageCost).toFixed(2));
    const unrealizedReturn = kind === "FUTURES"
      ? marketValue
      : Number((marketValue - costBasis).toFixed(2));
    const couponKey = kind === "BOND" ? instrumentKey(holding.symbol, "BOND") : null;
    const realizedReturn = Number((
      (holding.realizedReturn ?? 0) + (couponKey ? lifetimeCouponIncome.get(couponKey) ?? 0 : 0)
    ).toFixed(2));
    const totalReturn = Number((unrealizedReturn + realizedReturn).toFixed(2));
    const fillSummary = intradayFills.get(key) ?? emptyIntradayFillSummary();
    const dayReturn = positionDayChange(
      holding.quantity,
      quote.lastPrice,
      quote.previousClose,
      fillSummary,
      multiplier,
    );
    const openingQuantity = holding.quantity - fillSummary.buyQuantity + fillSummary.sellQuantity;
    const dayReturnCapital = kind === "FUTURES"
      ? Math.abs(openingQuantity) * quote.previousClose * multiplier + fillSummary.buyValue * multiplier
      : openingQuantity * quote.previousClose + fillSummary.buyValue;
    return {
      ...holding,
      name: quote.name,
      lastPrice: quote.lastPrice,
      marketValue,
      totalReturn,
      totalReturnPercent: (lifetimeInvested.get(key) ?? costBasis) > 0
        ? (totalReturn / (lifetimeInvested.get(key) ?? costBasis)) * 100
        : 0,
      realizedReturn,
      unrealizedReturn,
      dayReturn: dayReturn == null
        ? null
        : Number((dayReturn + (couponKey ? intradayCouponIncome.get(couponKey) ?? 0 : 0)).toFixed(2)),
      dayReturnPercent: dayReturn != null && dayReturnCapital > 0
        ? ((dayReturn + (couponKey ? intradayCouponIncome.get(couponKey) ?? 0 : 0)) / dayReturnCapital) * 100
        : null,
      sparkline: quote.sparkline,
    };
  });
  const equityValue = Number(marketValues.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0).toFixed(2));
  const totalValue = Number((portfolio.cashBalance + equityValue).toFixed(2));
  const positionDayChangeTotal = allIntradayInstrumentsQuoted
    ? [...new Set([
        ...marketValues.map((holding) => instrumentKey(
          holding.symbol,
          instrumentKindOf(holding.instrumentKind),
        )),
        ...intradayFills.keys(),
      ])].reduce((total, key) => {
        const quote = quoteByInstrument.get(key);
        if (!quote) return total;
        const holding = marketValues.find((row) => instrumentKey(
          row.symbol,
          instrumentKindOf(row.instrumentKind),
        ) === key);
        const currentQuantity = holding?.quantity ?? 0;
        return total + (positionDayChange(
          currentQuantity,
          quote.lastPrice,
          quote.previousClose,
          intradayFills.get(key) ?? emptyIntradayFillSummary(),
          holding?.contractSize ?? 1,
        ) ?? 0);
      }, 0)
    : null;
  const sessionCashFlowTotal = Number(sessionCashFlows._sum.amount?.toString() ?? 0)
    + Number(sessionPortfolioTransfers._sum.amount?.toString() ?? 0);
  const dayChange = positionDayChangeTotal == null
    ? null
    : Number((positionDayChangeTotal + [...intradayCouponIncome.values()].reduce(
      (sum, value) => sum + value,
      0,
    ) + sessionCashFlowTotal).toFixed(2));
  const unrealizedReturn = Number(marketValues.reduce(
    (sum, holding) => sum + (holding.unrealizedReturn ?? 0),
    0,
  ).toFixed(2));
  const realizedReturn = Number((
    (portfolio.realizedReturn ?? 0) + [...lifetimeCouponIncome.values()].reduce(
      (sum, value) => sum + value,
      0,
    )
  ).toFixed(2));
  const totalReturn = Number((unrealizedReturn + realizedReturn).toFixed(2));
  const currentCostBasis = marketValues.reduce(
    (sum, holding) => sum + (holding.instrumentKind === "FUTURES"
      ? Math.abs(holding.quantity) * holding.averageCost * (holding.contractSize ?? 1)
      : holding.quantity * holding.averageCost),
    0,
  );
  const lifetimeCostBasis = [...lifetimeInvested.values()].reduce((sum, value) => sum + value, 0);
  const totalCostBasis = lifetimeCostBasis > 0 ? lifetimeCostBasis : currentCostBasis;
  const allocationBasisValues = marketValues.map((holding) => {
    const kind = instrumentKindOf(holding.instrumentKind);
    if (kind === "FUTURES") {
      // Futures marketValue is unrealized P&L and can be negative. Allocation
      // represents exposure, so use the absolute marked contract notional.
      return Math.abs(holding.quantity) * Math.max(0, holding.lastPrice ?? 0) * (holding.contractSize ?? 1);
    }
    return Math.max(0, holding.marketValue ?? 0);
  });
  const totalAllocationBasis = allocationBasisValues.reduce((sum, value) => sum + value, 0);

  return {
    ...portfolio,
    holdings: marketValues.map((holding, index) => ({
      ...holding,
      weightPercent: totalAllocationBasis > 0
        ? (allocationBasisValues[index]! / totalAllocationBasis) * 100
        : 0,
    })),
    valuationAvailable: true,
    equityValue,
    totalValue,
    dayChange,
    dayChangePercent: dayChange != null && totalValue - dayChange > 0
      ? (dayChange / (totalValue - dayChange)) * 100
      : null,
    totalReturn,
    totalReturnPercent: totalCostBasis > 0 ? (totalReturn / totalCostBasis) * 100 : 0,
    realizedReturn,
    unrealizedReturn,
    unrealizedReturnPercent: currentCostBasis > 0 ? (unrealizedReturn / currentCostBasis) * 100 : 0,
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
    const quote = await client.getQuote(item.symbol, instrumentKindOf(item.instrumentKind));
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
