import type {
  PortfolioSnapshot,
  PricePoint,
  TerminalChartRange,
  TseMarketClient,
} from "@/lib/terminal/types";
import {
  buildChartBucketsForRange,
  computePeriodChangePercent,
} from "@/lib/account/portfolio-chart-series";
import { prisma } from "@/server/db";

type MarketInstrumentKind = "STOCK" | "BOND" | "FUTURES";
type PositionState = { quantity: number; averageCost: number; contractSize: number };
type PortfolioEvent = {
  id: string;
  at: number;
  recordedAt: number;
  symbol: string;
  instrumentKind: MarketInstrumentKind;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  contractSize: number;
  kind: "FILL" | "BOND_REDEMPTION";
};
type CashPoint = { at: number; balance: number; id: string };
type Instrument = { symbol: string; kind: MarketInstrumentKind };

const RANGES: TerminalChartRange[] = ["1D", "1W", "1M", "3M", "1Y", "ALL"];
const RANGE_MS: Partial<Record<TerminalChartRange, number>> = {
  "1D": 24 * 60 * 60_000,
  "1W": 7 * 24 * 60 * 60_000,
  "1M": 30 * 24 * 60 * 60_000,
  "3M": 90 * 24 * 60 * 60_000,
  "1Y": 365 * 24 * 60 * 60_000,
};
const MAX_CHART_POINTS = 900;

type HistoryOptions = {
  ranges?: TerminalChartRange[];
};

function instrumentKey(instrument: Instrument): string {
  return `${instrument.kind}:${instrument.symbol.toUpperCase()}`;
}

function toNumber(value: { toString(): string } | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number(value?.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

function kindOf(value: string): MarketInstrumentKind | null {
  return value === "STOCK" || value === "BOND" || value === "FUTURES" ? value : null;
}

function applyPortfolioEvent(
  event: PortfolioEvent,
  positions: Map<string, PositionState>,
  lastPrices: Map<string, number>,
): void {
  const key = instrumentKey({ symbol: event.symbol, kind: event.instrumentKind });
  const state = positions.get(key) ?? { quantity: 0, averageCost: 0, contractSize: event.contractSize };
  if (event.kind === "BOND_REDEMPTION") {
    state.quantity = 0;
    state.averageCost = 0;
    positions.set(key, state);
    return;
  }

  const currentQuantity = state.quantity;
  const delta = event.quantity * (event.side === "BUY" ? 1 : -1);
  const nextQuantity = currentQuantity + delta;
  if (event.instrumentKind === "FUTURES") {
    const closingQuantity = currentQuantity * delta < 0
      ? Math.min(Math.abs(currentQuantity), Math.abs(delta))
      : 0;
    const openedQuantity = Math.abs(delta) - closingQuantity;
    if (Math.abs(nextQuantity) < 1e-10) {
      state.averageCost = 0;
    } else if (Math.abs(currentQuantity) < 1e-10 || (openedQuantity > 0 && closingQuantity === 0)) {
      state.averageCost = (
        Math.abs(currentQuantity) * state.averageCost + openedQuantity * event.price
      ) / Math.abs(nextQuantity);
    } else if (openedQuantity > 0) {
      state.averageCost = event.price;
    }
    state.contractSize = event.contractSize;
  }
  state.quantity = nextQuantity;
  positions.set(key, state);

  // The fill price is a real observation and can seed the line until a candle arrives.
  if (!lastPrices.has(key)) lastPrices.set(key, event.price);
}

function evenlySample(points: PricePoint[]): PricePoint[] {
  if (points.length <= MAX_CHART_POINTS) return points;
  const sampled: PricePoint[] = [];
  for (let index = 0; index < MAX_CHART_POINTS; index += 1) {
    const sourceIndex = Math.round(index * (points.length - 1) / (MAX_CHART_POINTS - 1));
    const point = points[sourceIndex];
    if (point && sampled[sampled.length - 1]?.t !== point.t) sampled.push(point);
  }
  return sampled;
}

async function mapWithConcurrency<T, U>(
  rows: T[],
  concurrency: number,
  mapRow: (row: T) => Promise<U>,
): Promise<U[]> {
  const results = new Array<U>(rows.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, async () => {
    while (nextIndex < rows.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapRow(rows[index]!);
    }
  }));
  return results;
}

function makeRangeSeries(input: {
  range: TerminalChartRange;
  now: number;
  currentValue: number;
  cashBalance: number;
  events: PortfolioEvent[];
  cashPoints: CashPoint[];
  history: Map<string, Partial<Record<TerminalChartRange, PricePoint[]>>>;
}): PricePoint[] {
  const { range, now, currentValue, cashBalance, events, cashPoints, history } = input;
  let rangeStart = now - (RANGE_MS[range] ?? 0);
  if (range === "ALL") {
    rangeStart = now;
    for (const event of events) rangeStart = Math.min(rangeStart, event.at);
    for (const point of cashPoints) rangeStart = Math.min(rangeStart, point.at);
    for (const ranges of history.values()) {
      for (const point of ranges.ALL ?? []) rangeStart = Math.min(rangeStart, point.t);
    }
  }
  const candleRange: TerminalChartRange = range === "1D" ? "1D" : range === "1W" ? "1W" : "ALL";
  const seedRange: TerminalChartRange = range === "1D" ? "1W" : "ALL";
  const priceEvents: { at: number; key: string; value: number }[] = [];

  for (const [key, ranges] of history) {
    const source = ranges[candleRange] ?? [];
    const seedSource = ranges[seedRange] ?? [];
    const prior = seedSource.filter((point) => point.t < rangeStart).at(-1);
    if (prior && Number.isFinite(prior.v)) {
      priceEvents.push({ at: rangeStart, key, value: prior.v });
    }
    for (const point of source) {
      if (point.t >= rangeStart && point.t <= now && Number.isFinite(point.v)) {
        priceEvents.push({ at: point.t, key, value: point.v });
      }
    }
  }
  priceEvents.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));

  const positions = new Map<string, PositionState>();
  const lastPrices = new Map<string, number>();
  let eventIndex = 0;
  while (eventIndex < events.length && events[eventIndex]!.at < rangeStart) {
    applyPortfolioEvent(events[eventIndex]!, positions, lastPrices);
    eventIndex += 1;
  }

  let cash = cashPoints.length === 0 ? cashBalance : 0;
  let cashIndex = 0;
  while (cashIndex < cashPoints.length && cashPoints[cashIndex]!.at < rangeStart) {
    cash = cashPoints[cashIndex]!.balance;
    cashIndex += 1;
  }

  const timeline = new Set<number>([rangeStart, now]);
  for (const event of events) if (event.at >= rangeStart && event.at <= now) timeline.add(event.at);
  for (const point of cashPoints) if (point.at >= rangeStart && point.at <= now) timeline.add(point.at);
  for (const point of priceEvents) timeline.add(point.at);
  const times = [...timeline].sort((a, b) => a - b);
  const values: PricePoint[] = [];
  let priceIndex = 0;

  for (const at of times) {
    while (priceIndex < priceEvents.length && priceEvents[priceIndex]!.at <= at) {
      const point = priceEvents[priceIndex]!;
      lastPrices.set(point.key, point.value);
      priceIndex += 1;
    }
    while (eventIndex < events.length && events[eventIndex]!.at <= at) {
      applyPortfolioEvent(events[eventIndex]!, positions, lastPrices);
      eventIndex += 1;
    }
    while (cashIndex < cashPoints.length && cashPoints[cashIndex]!.at <= at) {
      cash = cashPoints[cashIndex]!.balance;
      cashIndex += 1;
    }

    if (at === now) {
      values.push({ t: at, v: currentValue });
      continue;
    }

    let total = cash;
    let canValue = true;
    for (const [key, position] of positions) {
      if (Math.abs(position.quantity) < 1e-10) continue;
      const price = lastPrices.get(key);
      if (price == null) {
        canValue = false;
        break;
      }
      const [kind] = key.split(":", 1);
      total += kind === "FUTURES"
        ? position.quantity * (price - position.averageCost) * position.contractSize
        : position.quantity * price;
    }
    if (canValue && Number.isFinite(total)) {
      values.push({ t: at, v: Number(total.toFixed(2)) });
    }
  }

  return evenlySample(values);
}

/** Reconstruct live TSE portfolio value history from posted cash and executed fills. */
export async function addPortfolioHistory(
  snapshot: PortfolioSnapshot,
  client: TseMarketClient,
  options: HistoryOptions = {},
): Promise<PortfolioSnapshot> {
  if (!snapshot.valuationAvailable || snapshot.totalValue == null) return snapshot;
  // Crypto history is handled by its own ledger and price source; don't show a partial total.
  if (snapshot.holdings.some((holding) => holding.instrumentKind === "CRYPTO")) return snapshot;

  try {
    const [fillRows, redemptionRows, ledgerRows] = await Promise.all([
      prisma.terminalOrderFill.findMany({
        where: {
          order: {
            portfolioId: snapshot.portfolioId,
            executionVenue: "TSE",
            instrumentKind: { in: ["STOCK", "BOND", "FUTURES"] },
          },
        },
        orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          executedAt: true,
          createdAt: true,
          quantity: true,
          price: true,
          order: {
            select: { symbol: true, instrumentKind: true, side: true, contractSize: true },
          },
        },
      }),
      prisma.terminalPortfolioActivity.findMany({
        where: {
          portfolioId: snapshot.portfolioId,
          kind: "DIVIDEND",
          description: { startsWith: "Bond redemption ·" },
          symbol: { not: null },
          quantity: { not: null },
        },
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        select: { id: true, occurredAt: true, createdAt: true, symbol: true, quantity: true },
      }),
      prisma.terminalCashLedgerEntry.findMany({
        where: { portfolioId: snapshot.portfolioId, status: "POSTED" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, createdAt: true, availableCashAfter: true, reservedCashAfter: true },
      }),
    ]);

    const events: PortfolioEvent[] = fillRows.flatMap((fill) => {
      const instrumentKind = kindOf(fill.order.instrumentKind);
      if (!instrumentKind) return [];
      return [{
        id: fill.id,
        at: fill.executedAt.getTime(),
        recordedAt: fill.createdAt.getTime(),
        symbol: fill.order.symbol.toUpperCase(),
        instrumentKind,
        side: fill.order.side,
        quantity: toNumber(fill.quantity),
        price: toNumber(fill.price),
        contractSize: toNumber(fill.order.contractSize) || 1,
        kind: "FILL" as const,
      }];
    });
    for (const redemption of redemptionRows) {
      if (!redemption.symbol || redemption.quantity == null) continue;
      events.push({
        id: redemption.id,
        // Position and cash are updated together when RMA records the redemption.
        at: redemption.createdAt.getTime(),
        recordedAt: redemption.createdAt.getTime(),
        symbol: redemption.symbol.toUpperCase(),
        instrumentKind: "BOND",
        side: "SELL",
        quantity: toNumber(redemption.quantity),
        price: 0,
        contractSize: 1,
        kind: "BOND_REDEMPTION",
      });
    }
    events.sort((a, b) => a.at - b.at || a.recordedAt - b.recordedAt || a.id.localeCompare(b.id));

    const reconstructedPositions = new Map<string, PositionState>();
    const knownPrices = new Map<string, number>();
    for (const event of events) applyPortfolioEvent(event, reconstructedPositions, knownPrices);
    const currentQuantities = new Map<string, number>();
    for (const holding of snapshot.holdings) {
      const kind = kindOf(holding.instrumentKind ?? "STOCK");
      if (kind) currentQuantities.set(
        instrumentKey({ symbol: holding.symbol, kind }),
        holding.quantity,
      );
    }
    const positionKeys = new Set([...reconstructedPositions.keys(), ...currentQuantities.keys()]);
    if ([...positionKeys].some((key) => Math.abs(
      (reconstructedPositions.get(key)?.quantity ?? 0) - (currentQuantities.get(key) ?? 0),
    ) > 1e-6)) {
      // Do not render a misleading cash-only history when local fills don't
      // reconstruct the current holdings exactly.
      return { ...snapshot, dayChange: null, dayChangePercent: null };
    }

    const cashPoints: CashPoint[] = ledgerRows.map((row) => ({
      id: row.id,
      at: row.createdAt.getTime(),
      balance: Number((toNumber(row.availableCashAfter) + toNumber(row.reservedCashAfter)).toFixed(2)),
    }));
    const instruments = new Map<string, Instrument>();
    const currentInstrumentKeys = new Set<string>();
    for (const event of events) instruments.set(instrumentKey({
      symbol: event.symbol,
      kind: event.instrumentKind,
    }), {
      symbol: event.symbol,
      kind: event.instrumentKind,
    });
    for (const holding of snapshot.holdings) {
      const kind = kindOf(holding.instrumentKind ?? "STOCK");
      if (kind) {
        const instrument = { symbol: holding.symbol.toUpperCase(), kind };
        const key = instrumentKey(instrument);
        instruments.set(key, instrument);
        currentInstrumentKeys.add(key);
      }
    }

    const now = Date.now();
    const recentDayKeys = new Set(events
      .filter((event) => event.at >= now - RANGE_MS["1D"]!)
      .map((event) => instrumentKey({ symbol: event.symbol, kind: event.instrumentKind })));
    const recentWeekKeys = new Set(events
      .filter((event) => event.at >= now - RANGE_MS["1W"]!)
      .map((event) => instrumentKey({ symbol: event.symbol, kind: event.instrumentKind })));
    const requestedRanges = options.ranges ?? RANGES;
    const needsLongHistory = requestedRanges.some((range) =>
      range !== "1D" && range !== "1W",
    );
    const requests = [...instruments.entries()].flatMap(([key, instrument]) => {
      const current = currentInstrumentKeys.has(key);
      const dayHistory = requestedRanges.includes("1D") && (current || recentDayKeys.has(key));
      const weekHistory = requestedRanges.includes("1W") && (current || recentWeekKeys.has(key));
      const needed = new Set<TerminalChartRange>();
      if (dayHistory) {
        needed.add("1D");
        needed.add("1W");
      }
      if (weekHistory) {
        needed.add("1W");
        needed.add("ALL");
      }
      if (needsLongHistory) needed.add("ALL");
      return [...needed].map((range) => ({ instrument, range }));
    });
    const candles = await mapWithConcurrency(requests, 6, async ({ instrument, range }) => {
      try {
        return {
          key: instrumentKey(instrument),
          range,
          points: await client.getPriceHistory(instrument.symbol, range, instrument.kind),
        };
      } catch {
        return { key: instrumentKey(instrument), range, points: [] as PricePoint[] };
      }
    });
    const history = new Map<string, Partial<Record<TerminalChartRange, PricePoint[]>>>();
    for (const result of candles) {
      const ranges = history.get(result.key) ?? {};
      ranges[result.range] = result.points;
      history.set(result.key, ranges);
    }

    const seriesByRange = Object.fromEntries(RANGES.map((range) => [
      range,
      requestedRanges.includes(range)
        ? makeRangeSeries({
            range,
            now,
            currentValue: snapshot.totalValue!,
            cashBalance: snapshot.cashBalance,
            events,
            cashPoints,
            history,
          })
        : [],
    ])) as Record<TerminalChartRange, PricePoint[]>;
    const dailySeries = seriesByRange["1D"].map((point) => ({
      t: point.t,
      at: point.t,
      v: point.v,
    }));
    const dailyBuckets = dailySeries.length > 0
      ? buildChartBucketsForRange(dailySeries, "1D", new Date(now), snapshot.totalValue)
      : [];
    const dailyStartValue = dailyBuckets[0]?.v;
    const dailyEndValue = dailyBuckets[dailyBuckets.length - 1]?.v;
    const dayChange = dailyStartValue == null || dailyEndValue == null
      ? null
      : Number((dailyEndValue - dailyStartValue).toFixed(2));

    return {
      ...snapshot,
      dayChange,
      dayChangePercent: dailyStartValue == null || dailyEndValue == null
        ? null
        : computePeriodChangePercent(dailyStartValue, dailyEndValue),
      seriesByRange,
    };
  } catch {
    return { ...snapshot, dayChange: null, dayChangePercent: null };
  }
}
