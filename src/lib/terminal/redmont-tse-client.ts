import type {
  CancelOrderResult,
  ExternalTseOrderSnapshot,
  FuturesContractSummary,
  MarketStatusSnapshot,
  OrderPreviewInput,
  OrderPreviewResult,
  OrderRecord,
  PricePoint,
  SecurityDetail,
  SecuritySummary,
  SubmitOrderResult,
  TerminalChartRange,
  TseClient,
  TseClientContext,
} from "@/lib/terminal/types";
import { validateOrderPreview } from "@/lib/terminal/order-validation";
import { estimateTerminalTradingFee } from "@/lib/terminal/trading-fees";
import {
  isTseDailyMaintenanceWindow,
  tseTradingDayStart,
  TSE_DAILY_MAINTENANCE_MESSAGE,
} from "@/lib/terminal/trading-hours";

const DEFAULT_BASE_URL = "https://market.installe.us";
const REQUEST_TIMEOUT_MS = 8_000;
const MARKET_LIST_TTL_MS = 15_000;
const QUOTE_TTL_MS = 5_000;
const DETAIL_TTL_MS = 15_000;
const CANDLE_TTL_MS = 30_000;
const STATUS_TTL_MS = 3_000;

type JsonObject = Record<string, unknown>;
type CacheEntry = { expiresAt: number; value: Promise<unknown> };

const cache = new Map<string, CacheEntry>();

class TseHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly ambiguous: boolean,
  ) {
    super(message);
    this.name = "TseHttpError";
  }
}

function record(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function field(source: JsonObject | null, ...keys: string[]): unknown {
  if (!source) return undefined;
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numeric(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = typeof value === "number" ? value : Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function apiBaseUrl(): string {
  return (process.env.ROBINHOOD_TSE_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function tradingApiKey(): string | null {
  return process.env.ROBINHOOD_TSE_TRADING_API_KEY?.trim() || null;
}

function isPaperTradingEnabled(): boolean {
  return ["true", "1", "yes"].includes(
    String(process.env.ROBINHOOD_PAPER_TRADING ?? "").trim().toLowerCase(),
  );
}

function cacheValue<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.value as Promise<T>;

  const value = load().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expiresAt: Date.now() + ttlMs, value });
  return value;
}

function parseArray(value: unknown, ...wrapperKeys: string[]): unknown[] {
  if (Array.isArray(value)) return value;
  const root = record(value);
  for (const key of wrapperKeys) {
    if (Array.isArray(root?.[key])) return root[key] as unknown[];
  }
  const data = record(root?.data);
  for (const key of wrapperKeys) {
    if (Array.isArray(data?.[key])) return data[key] as unknown[];
  }
  if (Array.isArray(root?.data)) return root.data;
  return [];
}

async function fetchJson(
  path: string,
  options: { method?: "GET" | "POST" | "DELETE"; body?: JsonObject; authenticated?: boolean } = {},
): Promise<unknown> {
  const apiKey = options.authenticated ? tradingApiKey() : null;
  if (options.authenticated && !apiKey) {
    throw new TseHttpError("TSE trading is not configured.", 401, false);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(apiKey ? { "X-API-Key": apiKey } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new TseHttpError(
      "TSE could not be reached. The order result needs reconciliation.",
      null,
      options.method === "POST",
    );
  }

  if (!response.ok) {
    const ambiguous = options.method === "POST" && response.status >= 500;
    throw new TseHttpError(
      ambiguous
        ? "TSE returned an unclear order result. The order needs reconciliation."
        : `TSE returned an unsuccessful response (${response.status}).`,
      response.status,
      ambiguous,
    );
  }

  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    if (options.method === "POST") {
      throw new TseHttpError("TSE accepted the request but returned no usable order record.", response.status, true);
    }
    throw new TseHttpError("TSE returned an invalid response.", response.status, false);
  }
}

function getSymbol(row: JsonObject | null): string | null {
  return text(field(row, "symbol", "ticker", "stock_symbol"))?.toUpperCase() ?? null;
}

function marketStatusFor(row: JsonObject | null): SecuritySummary["tradingStatus"] {
  const rawStatus = String(field(row, "status", "trading_status", "tradingStatus") ?? "")
    .trim()
    .toLowerCase();
  const halted = field(row, "trading_halted", "tradingHalted", "halted");
  if (halted === true || ["halted", "suspended", "closed", "delisted"].includes(rawStatus)) {
    return "halted";
  }
  if (["delayed", "delayed_data"].includes(rawStatus)) return "delayed";
  if (["active", "open", "trading", "listed"].includes(rawStatus) || halted === false) {
    return "trading";
  }
  return "trading";
}

function stockInstrument(row: JsonObject | null): boolean {
  const kind = String(field(row, "instrumentType", "instrument_type", "type") ?? "stock")
    .trim()
    .toLowerCase();
  return kind === "stock" || kind === "equity";
}

function mapSummary(stock: JsonObject, market: JsonObject | null): SecuritySummary | null {
  const symbol = getSymbol(market) ?? getSymbol(stock);
  if (!symbol || !stockInstrument(market)) return null;

  const lastPrice = numeric(field(market, "lastPrice", "last_price", "currentPrice", "current_price"))
    ?? numeric(field(stock, "currentPrice", "current_price", "lastPrice", "last_price", "ipo_price"));
  if (lastPrice == null || lastPrice <= 0) return null;

  const dayChange = numeric(field(market, "change", "day_change"))
    ?? numeric(field(stock, "change", "dayChange", "day_change"))
    ?? 0;
  const directPercent = numeric(field(market, "changePercent", "change_percent", "day_change_percent"))
    ?? numeric(field(stock, "changePercent", "dayChangePercent", "day_change_percent"));
  const previousClose = numeric(field(market, "previousClose", "previous_close", "prevClose", "prev_close"))
    ?? numeric(field(stock, "previousClose", "previous_close", "prevClose", "prev_close"))
    ?? (lastPrice - dayChange > 0 ? lastPrice - dayChange : lastPrice);
  const dayChangePercent = directPercent ?? (previousClose > 0 ? (dayChange / previousClose) * 100 : 0);
  const name = text(field(market, "name", "companyName", "company_name"))
    ?? text(field(stock, "companyName", "company_name", "name"))
    ?? symbol;

  return {
    symbol,
    name,
    lastPrice,
    previousClose,
    dayChange,
    dayChangePercent,
    volume: numeric(field(market, "volume", "volume_24h", "volume24h"))
      ?? numeric(field(stock, "volume_24h", "volume24h", "volume"))
      ?? 0,
    marketCap: numeric(field(stock, "market_cap", "marketCap"))
      ?? numeric(field(market, "marketCap", "market_cap")),
    tradingStatus: marketStatusFor(market ?? stock),
    sparkline: [],
    instrumentKind: "STOCK",
  };
}

function percentage(value: unknown): number | null {
  const rate = numeric(value);
  if (rate == null) return null;
  return rate >= 0 && rate <= 1 ? rate * 100 : rate;
}

function bondTradingStatus(row: JsonObject | null): SecuritySummary["tradingStatus"] {
  const status = String(field(row, "status", "trading_status", "tradingStatus") ?? "active")
    .trim()
    .toLowerCase();
  return ["active", "open", "trading", "listed"].includes(status) ? "trading" : "halted";
}

function mapBondTerms(bond: JsonObject, quote: JsonObject | null): NonNullable<SecuritySummary["bond"]> | null {
  const bondId = text(field(bond, "bond_id", "bondId", "id"));
  const symbol = getSymbol(quote) ?? getSymbol(bond);
  if (!bondId || !symbol) return null;
  return {
    bondId,
    issuer: text(field(quote, "issuerName", "issuer_name"))
      ?? text(field(bond, "issuerName", "issuer_name"))
      ?? symbol,
    type: text(field(quote, "bondType", "bond_type"))
      ?? text(field(bond, "bondType", "bond_type")),
    faceValue: numeric(field(quote, "faceValue", "face_value"))
      ?? numeric(field(bond, "faceValue", "face_value")),
    couponRate: percentage(field(bond, "couponRate", "coupon_rate")),
    couponFrequency: text(field(bond, "couponFrequency", "coupon_frequency")),
    issueDate: text(field(bond, "issueDate", "issue_date")),
    maturityDate: text(field(bond, "maturityDate", "maturity_date")),
    callable: field(bond, "callable") === true,
    callPrice: numeric(field(bond, "callPrice", "call_price")),
    callDate: text(field(bond, "callDate", "call_date")),
    yieldToMaturity: percentage(field(bond, "yieldToMaturity", "yield_to_maturity")),
    daysToMaturity: numeric(field(bond, "daysToMaturity", "days_to_maturity")),
    nextCouponDate: text(field(bond, "nextCouponDate", "next_coupon_date")),
    accruedInterest: numeric(field(bond, "accruedInterest", "accrued_interest")),
    dirtyPrice: numeric(field(bond, "dirtyPrice", "dirty_price")),
  };
}

function mapBondSummary(bond: JsonObject, quote: JsonObject | null = null): SecuritySummary | null {
  const symbol = getSymbol(quote) ?? getSymbol(bond);
  if (!symbol) return null;
  const lastPrice = numeric(field(quote, "lastPrice", "last_price", "currentPrice", "current_price"))
    ?? numeric(field(bond, "currentPrice", "current_price", "lastPrice", "last_price", "price"));
  if (lastPrice == null || lastPrice <= 0) return null;
  const bondTerms = mapBondTerms(bond, quote);
  if (!bondTerms) return null;
  const dayChange = numeric(field(quote, "change", "day_change", "daily_change")) ?? 0;
  const previousClose = lastPrice - dayChange > 0 ? lastPrice - dayChange : lastPrice;
  const dayChangePercent = numeric(field(quote, "changePercent", "change_percent", "day_change_percent"))
    ?? (previousClose > 0 ? (dayChange / previousClose) * 100 : 0);
  return {
    symbol,
    name: bondTerms.issuer,
    lastPrice,
    previousClose,
    dayChange,
    dayChangePercent,
    volume: numeric(field(quote, "volume", "volume_24h", "volume24h"))
      ?? numeric(field(bond, "volume_24h", "volume24h", "volume"))
      ?? 0,
    marketCap: null,
    tradingStatus: bondTradingStatus({ ...bond, ...(quote ?? {}) }),
    sparkline: [],
    instrumentKind: "BOND",
    bond: bondTerms,
  };
}

function mapFuturesContract(value: unknown): FuturesContractSummary | null {
  const row = record(value);
  if (!row) return null;
  const futuresId = text(field(row, "futures_id", "futuresId", "id"));
  const symbol = getSymbol(row);
  if (!futuresId || !symbol) return null;
  return {
    futuresId,
    symbol,
    name: text(field(row, "name", "contract_name", "contractName")) ?? symbol,
    expirationDate: text(field(
      row,
      "expiration_date",
      "expirationDate",
      "expiry_date",
      "expiryDate",
      "expires_at",
      "expiresAt",
      "expiration",
      "expiry",
    )),
    status: marketStatusFor(row),
    contractSize: numeric(field(row, "contract_size", "contractSize")),
    tickSize: numeric(field(row, "tick_size", "tickSize")),
    initialMarginPercent: percentage(field(row, "initial_margin_rate", "initialMarginRate")),
    maintenanceMarginPercent: percentage(field(row, "maint_margin_rate", "maintenance_margin_rate", "maintenanceMarginRate")),
    settlementPrice: numeric(field(row, "settlement_price", "settlementPrice")),
    lastPrice: numeric(field(
      row,
      "last_trade_price",
      "lastTradePrice",
      "last_price",
      "lastPrice",
      "current_price",
      "currentPrice",
    )),
    markPrice: numeric(field(row, "mark_price", "markPrice")),
  };
}

function configuredFuturesSymbols(): string[] {
  return [...new Set((process.env.ROBINHOOD_TSE_CFUT_SYMBOLS ?? "")
    .split(/[\s,;]+/)
    .map((symbol) => symbol.trim().toUpperCase())
    .filter((symbol) => /^[A-Z0-9][A-Z0-9.-]{0,31}$/.test(symbol)))];
}

function unwrapRecord(value: unknown, ...keys: string[]): JsonObject | null {
  const root = record(value);
  if (!root) return null;
  for (const key of keys) {
    const nested = record(root[key]);
    if (nested) return nested;
  }
  return record(root.data) ?? root;
}

function futuresBookPrices(book: JsonObject | null): { bid: number | null; ask: number | null } {
  const bids = parseArray(field(book, "bids"), "levels", "items");
  const asks = parseArray(field(book, "asks"), "levels", "items");
  const firstLevelPrice = (rows: unknown[]) => numeric(field(record(rows[0]), "price"));
  return {
    bid: numeric(field(book, "best_bid", "bestBid")) ?? firstLevelPrice(bids),
    ask: numeric(field(book, "best_ask", "bestAsk")) ?? firstLevelPrice(asks),
  };
}

function mapFuturesSummary(contract: FuturesContractSummary, raw: JsonObject, book: JsonObject | null): SecuritySummary | null {
  const { bid, ask } = futuresBookPrices(book);
  const isTxxThree = contract.symbol.toUpperCase() === "TXX.3";
  const bookMark = bid != null && ask != null ? (bid + ask) / 2 : bid ?? ask;
  const lastPrice = isTxxThree
    ? contract.markPrice ?? bookMark ?? contract.settlementPrice
    : contract.lastPrice ?? contract.markPrice ?? bookMark ?? contract.settlementPrice;
  if (lastPrice == null || lastPrice <= 0) return null;
  return {
    symbol: contract.symbol,
    name: contract.name,
    lastPrice,
    previousClose: contract.settlementPrice ?? lastPrice,
    dayChange: contract.settlementPrice == null ? 0 : lastPrice - contract.settlementPrice,
    dayChangePercent: contract.settlementPrice ? ((lastPrice - contract.settlementPrice) / contract.settlementPrice) * 100 : 0,
    volume: numeric(field(book, "volume", "total_volume", "totalVolume")) ?? 0,
    marketCap: null,
    tradingStatus: contract.status,
    sparkline: [],
    instrumentKind: "FUTURES",
    futures: contract,
  };
}

/** Use the same 2 AM session baseline as the security chart's 1D range. */
function applySessionChange(summary: SecuritySummary, history: PricePoint[]): SecuritySummary {
  if (history.length === 0) return summary;
  const sessionStart = tseTradingDayStart().getTime();
  let baseline: PricePoint | undefined;
  for (const point of history) {
    if (point.t > sessionStart) break;
    baseline = point;
  }
  baseline ??= history[0];
  if (!baseline || !Number.isFinite(baseline.v) || baseline.v <= 0) return summary;

  const dayChange = summary.lastPrice - baseline.v;
  return {
    ...summary,
    previousClose: baseline.v,
    dayChange,
    dayChangePercent: (dayChange / baseline.v) * 100,
  };
}

function parseMarketSymbols(value: unknown): Map<string, JsonObject> {
  const symbols = parseArray(value, "symbols", "items");
  const result = new Map<string, JsonObject>();
  for (const item of symbols) {
    const row = record(item);
    const symbol = getSymbol(row);
    if (row && symbol && stockInstrument(row)) result.set(symbol, row);
  }
  return result;
}

function parseStockRows(value: unknown): JsonObject[] {
  return parseArray(value, "stocks", "items")
    .map(record)
    .filter((row): row is JsonObject => row !== null)
    .filter((row) => stockInstrument(row));
}

function mapExternalStatus(value: unknown): ExternalTseOrderSnapshot["status"] {
  const status = String(value ?? "").trim().toLowerCase();
  if (["filled", "executed", "complete", "completed"].includes(status)) return "filled";
  if (["partial", "partially_filled", "partially-filled", "partially filled"].includes(status)) return "partial";
  if (["cancelled", "canceled", "expired"].includes(status)) return "cancelled";
  if (["rejected", "failed"].includes(status)) return "rejected";
  return "open";
}

function mapExternalOrder(value: unknown): ExternalTseOrderSnapshot | null {
  const root = record(value);
  if (!root) return null;
  const data = record(field(root, "data"));
  const row = record(field(root, "order")) ?? record(field(data, "order")) ?? data ?? root;
  const id = text(field(row, "order_id", "orderId", "id"));
  if (!id) return null;

  const rawTime = text(field(row, "updated_ts", "updatedAt", "updated_at", "created_ts"));
  const parsedTime = rawTime ? new Date(rawTime) : null;
  return {
    id,
    status: mapExternalStatus(field(row, "status", "state")),
    quantity: numeric(field(row, "original_qty", "originalQty", "quantity")),
    filledQuantity: numeric(field(row, "filled_qty", "filledQty", "filled_quantity", "filledQuantity", "executed_qty", "executedQty", "cum_qty")),
    averageFillPrice: numeric(field(row, "avg_fill_price", "avgFillPrice", "average_fill_price", "filled_avg_price", "average_price", "avg_price")),
    rejectReason: text(field(row, "rejection_reason", "rejectReason", "rejectionReason")),
    updatedAt: parsedTime && Number.isFinite(parsedTime.getTime()) ? parsedTime.toISOString() : null,
  };
}

function externalOrderRecord(
  snapshot: ExternalTseOrderSnapshot,
  input: OrderPreviewInput,
  name: string,
  estimatedValue: number,
): OrderRecord {
  const now = snapshot.updatedAt ?? new Date().toISOString();
  return {
    id: snapshot.id,
    portfolioId: input.portfolioId,
    symbol: input.symbol.toUpperCase(),
    name,
    side: input.side,
    type: input.type,
    status: snapshot.status,
    quantity: snapshot.quantity ?? input.quantity,
    filledQuantity: snapshot.filledQuantity ?? 0,
    limitPrice: input.type === "limit" ? input.limitPrice ?? null : null,
    averageFillPrice: snapshot.averageFillPrice,
    estimatedValue,
    fee: null,
    platformFee: null,
    marketFee: null,
    submittedAt: now,
    updatedAt: now,
    rejectReason: snapshot.rejectReason,
    instrumentKind: input.instrumentKind === "FUTURES" ? "FUTURES" : input.instrumentKind === "BOND" ? "BOND" : "STOCK",
    executionVenue: "TSE",
  };
}

function milliseconds(value: unknown): number | null {
  if (typeof value === "number") return value < 10_000_000_000 ? value * 1000 : value;
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function marketUnavailableStatus(): MarketStatusSnapshot {
  return {
    status: "closed",
    label: "Market connection unavailable",
    asOf: new Date().toISOString(),
    nextOpenAt: null,
    nextCloseAt: null,
  };
}

export class RedmontTseClient implements TseClient {
  readonly mode = "live" as const;
  readonly tradingAvailable = Boolean(tradingApiKey());
  readonly context: TseClientContext;

  constructor(context: TseClientContext) {
    this.context = context;
  }

  private async stockDirectory(): Promise<SecuritySummary[]> {
    return cacheValue(`directory:${apiBaseUrl()}`, MARKET_LIST_TTL_MS, async () => {
      const [stocksResult, symbolsResult] = await Promise.allSettled([
        fetchJson("/api/v1/stocks?limit=100"),
        fetchJson("/api/v1/market/symbols"),
      ]);
      const stocks = stocksResult.status === "fulfilled" ? parseStockRows(stocksResult.value) : [];
      const markets = symbolsResult.status === "fulfilled" ? parseMarketSymbols(symbolsResult.value) : new Map();

      const rows = new Map<string, SecuritySummary>();
      for (const stock of stocks) {
        const symbol = getSymbol(stock);
        if (!symbol) continue;
        const summary = mapSummary(stock, markets.get(symbol) ?? null);
        if (summary) rows.set(symbol, summary);
      }
      for (const [symbol, market] of markets) {
        if (rows.has(symbol)) continue;
        const summary = mapSummary(market, market);
        if (summary) rows.set(symbol, summary);
      }
      return [...rows.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
    });
  }

  private async bondDirectory(): Promise<SecuritySummary[]> {
    return cacheValue(`bond-directory:${apiBaseUrl()}`, MARKET_LIST_TTL_MS, async () => {
      const raw = await fetchJson("/api/v1/bonds?limit=100");
      const bonds = parseArray(raw, "bonds", "items")
        .map(record)
        .filter((bond): bond is JsonObject => bond !== null)
        .map((bond) => mapBondSummary(bond))
        .filter((bond): bond is SecuritySummary => bond !== null)
        .sort((a, b) => a.symbol.localeCompare(b.symbol));
      return bonds;
    });
  }

  async listFutures(query?: string): Promise<FuturesContractSummary[]> {
    try {
      const rows = await cacheValue(`futures-directory:${apiBaseUrl()}:${configuredFuturesSymbols().join(",")}`, MARKET_LIST_TTL_MS, async () => {
        const symbols = configuredFuturesSymbols();
        const contracts = await Promise.all(symbols.map(async (symbol) => {
          const data = await this.futuresData(symbol);
          return data?.contract ?? null;
        }));
        return contracts
          .filter((item): item is FuturesContractSummary => item !== null)
          .sort((a, b) => a.symbol.localeCompare(b.symbol));
      });
      const normalized = query?.trim().toLowerCase();
      return normalized
        ? rows.filter((row) => `${row.symbol} ${row.name}`.toLowerCase().includes(normalized))
        : rows;
    } catch {
      return [];
    }
  }

  private async futuresData(symbol: string): Promise<{ contract: FuturesContractSummary; raw: JsonObject; book: JsonObject | null } | null> {
    const normalized = symbol.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,31}$/.test(normalized)) return null;
    try {
      return await cacheValue(`futures-detail:${apiBaseUrl()}:${normalized}`, QUOTE_TTL_MS, async () => {
        const [contractValue, bookValue] = await Promise.all([
          fetchJson(`/api/v1/futures/${encodeURIComponent(normalized)}`),
          fetchJson(`/api/v1/futures/${encodeURIComponent(normalized)}/orderbook`).catch(() => null),
        ]);
        const raw = unwrapRecord(contractValue, "future", "contract", "data");
        let contract = mapFuturesContract(raw);
        if (!raw || !contract) return null;
        const book = unwrapRecord(bookValue, "orderbook", "book", "data");
        const { bid, ask } = futuresBookPrices(book);
        contract = {
          ...contract,
          markPrice: contract.markPrice ?? (bid != null && ask != null ? (bid + ask) / 2 : bid ?? ask) ?? contract.settlementPrice,
        };
        return { contract, raw, book };
      });
    } catch {
      return null;
    }
  }

  private async bondData(symbol: string): Promise<{ bond: JsonObject; quote: JsonObject | null } | null> {
    const normalized = symbol.trim().toUpperCase();
    if (!/^[A-Z0-9._-]{1,32}$/.test(normalized)) return null;
    return cacheValue(`bond-detail:${apiBaseUrl()}:${normalized}`, QUOTE_TTL_MS, async () => {
      const [bondValue, quoteValue] = await Promise.all([
        fetchJson(`/api/v1/bonds/${encodeURIComponent(normalized)}`).catch(() => null),
        fetchJson(`/api/v1/market/bond/${encodeURIComponent(normalized)}`).catch(() => null),
      ]);
      const bondRoot = record(bondValue);
      const quoteRoot = record(quoteValue);
      const bond = record(field(bondRoot, "bond", "data")) ?? bondRoot;
      const quote = record(field(quoteRoot, "quote", "market", "data")) ?? quoteRoot;
      if (!bond) return null;
      return { bond, quote };
    });
  }

  async getMarketStatus(): Promise<MarketStatusSnapshot> {
    try {
      return await cacheValue(`market-status:${apiBaseUrl()}`, STATUS_TTL_MS, async () => {
        const root = record(await fetchJson("/api/v1/market/status/trading"));
        if (!root) return marketUnavailableStatus();
        const haltValue = field(root, "trading_halted", "tradingHalted", "halted");
        const explicitStatus = String(field(root, "status", "market_status") ?? "").toLowerCase();
        if (typeof haltValue !== "boolean" && !explicitStatus) return marketUnavailableStatus();
        const halted = haltValue === true;
        const closed = halted || ["closed", "holiday", "halted"].includes(explicitStatus);
        return {
          status: closed ? "closed" : "open",
          label: halted ? "Trading halted" : closed ? "Market closed" : "Market open",
          asOf: new Date().toISOString(),
          nextOpenAt: null,
          nextCloseAt: null,
        } satisfies MarketStatusSnapshot;
      });
    } catch {
      return marketUnavailableStatus();
    }
  }

  async listSecurities(query?: string, instrumentKind: "STOCK" | "BOND" = "STOCK"): Promise<SecuritySummary[]> {
    try {
      const rows = instrumentKind === "BOND" ? await this.bondDirectory() : await this.stockDirectory();
      const normalized = query?.trim().toLowerCase();
      return normalized
        ? rows.filter((row) => `${row.symbol} ${row.name}`.toLowerCase().includes(normalized))
        : rows;
    } catch {
      return [];
    }
  }

  async getSecurity(symbol: string, instrumentKind: "STOCK" | "BOND" | "FUTURES" = "STOCK"): Promise<SecurityDetail | null> {
    const normalized = symbol.trim().toUpperCase();
    if (instrumentKind === "FUTURES") {
      const [data, quote] = await Promise.all([
        this.futuresData(normalized),
        this.getQuote(normalized, "FUTURES"),
      ]);
      if (!data) return null;
      const summary = quote ?? mapFuturesSummary(data.contract, data.raw, data.book);
      if (!summary) return null;
      const candles = await this.getPriceHistory(normalized, "1D", "FUTURES");
      return {
        ...summary,
        open: candles[0]?.v ?? summary.previousClose,
        high: candles.length ? Math.max(...candles.map((point) => point.v)) : summary.lastPrice,
        low: candles.length ? Math.min(...candles.map((point) => point.v)) : summary.lastPrice,
        description: `${summary.name} cash-settled futures contract. Long and short positions are marked to market.`,
        sector: "CFUT",
      };
    }
    if (instrumentKind === "BOND") {
      try {
        return await cacheValue(`bond-security:${apiBaseUrl()}:${normalized}`, DETAIL_TTL_MS, async () => {
          const [data, quote] = await Promise.all([
            this.bondData(normalized),
            this.getQuote(normalized, "BOND"),
          ]);
          if (!data) return null;
          const summary = quote ?? mapBondSummary(data.bond, data.quote);
          if (!summary) return null;
          return {
            ...summary,
            open: numeric(field(data.quote, "open", "openPrice", "open_price")) ?? summary.previousClose,
            high: numeric(field(data.quote, "high", "highPrice", "high_price")) ?? summary.lastPrice,
            low: numeric(field(data.quote, "low", "lowPrice", "low_price")) ?? summary.lastPrice,
            description: `${summary.bond?.issuer ?? summary.name} ${summary.bond?.type ?? ""} bond${summary.bond?.maturityDate ? ` maturing ${summary.bond.maturityDate}` : ""}.`.trim(),
            sector: summary.bond?.type ?? "Bond",
          } satisfies SecurityDetail;
        });
      } catch {
        return null;
      }
    }
    if (!/^[A-Z0-9.-]{1,16}$/.test(normalized)) return null;
    try {
      return await cacheValue(`security:${apiBaseUrl()}:${normalized}`, DETAIL_TTL_MS, async () => {
        const [stockResult, marketResult, directory, quote, history] = await Promise.all([
          fetchJson(`/api/v1/stocks/${encodeURIComponent(normalized)}`).catch(() => null),
          fetchJson(`/api/v1/market/${encodeURIComponent(normalized)}`).catch(() => null),
          this.stockDirectory(),
          this.getQuote(normalized, "STOCK"),
          this.getPriceHistory(normalized, "1D", "STOCK"),
        ]);
        const stockRoot = record(stockResult);
        const marketRoot = record(marketResult);
        const stock = record(field(stockRoot, "stock", "data")) ?? stockRoot;
        const market = record(field(marketRoot, "market", "data")) ?? marketRoot;
        const listed = directory.find((row) => row.symbol === normalized);
        if (!stock && !market && !listed) return null;
        if (stock && !stockInstrument(stock)) return null;

        const summarySource = stock ?? (listed as unknown as JsonObject | undefined) ?? market;
        const fallbackSummary = summarySource
          ? mapSummary(summarySource, market) ?? (listed ? { ...listed } : null)
          : null;
        const summary = quote ?? (fallbackSummary ? applySessionChange(fallbackSummary, history) : null);
        if (!summary) return null;
        const open = numeric(field(market, "open", "open_24h", "openPrice"))
          ?? numeric(field(stock, "open", "open_24h", "openPrice"))
          ?? summary.previousClose;
        return {
          ...summary,
          open,
          high: numeric(field(market, "high", "high_24h", "highPrice"))
            ?? numeric(field(stock, "high_24h", "high", "highPrice"))
            ?? summary.lastPrice,
          low: numeric(field(market, "low", "low_24h", "lowPrice"))
            ?? numeric(field(stock, "low_24h", "low", "lowPrice"))
            ?? summary.lastPrice,
          description: text(field(stock, "description", "overview"))
            ?? `${summary.name} is listed on the TSE stock market.`,
          sector: text(field(stock, "sector", "industry")) ?? "Other",
        } satisfies SecurityDetail;
      });
    } catch {
      return null;
    }
  }

  async getQuote(symbol: string, instrumentKind: "STOCK" | "BOND" | "FUTURES" = "STOCK"): Promise<SecuritySummary | null> {
    const normalized = symbol.trim().toUpperCase();
    if (instrumentKind === "FUTURES") {
      const data = await this.futuresData(normalized);
      if (!data) return null;
      const summary = mapFuturesSummary(data.contract, data.raw, data.book);
      if (!summary) return null;
      const candles = await this.getPriceHistory(normalized, "1D", "FUTURES");
      return {
        ...applySessionChange(summary, candles),
        sparkline: candles.slice(-36),
      };
    }
    if (instrumentKind === "BOND") {
      try {
        return await cacheValue(`bond-quote:${apiBaseUrl()}:${normalized}`, QUOTE_TTL_MS, async () => {
          const data = await this.bondData(normalized);
          if (!data) return null;
          const summary = mapBondSummary(data.bond, data.quote);
          if (!summary) return null;
          const sparkline = await this.getPriceHistory(normalized, "1D", "BOND");
          return {
            ...applySessionChange(summary, sparkline),
            sparkline: sparkline.slice(-36),
          };
        });
      } catch {
        return null;
      }
    }
    try {
      return await cacheValue(`quote:${apiBaseUrl()}:${normalized}`, QUOTE_TTL_MS, async () => {
        const rows = await this.stockDirectory();
        const listed = rows.find((row) => row.symbol === normalized);
        if (!listed) return null;
        const [marketValue, sparkline] = await Promise.all([
          fetchJson(`/api/v1/market/${encodeURIComponent(normalized)}`).catch(() => null),
          this.getPriceHistory(normalized, "1D", "STOCK"),
        ]);
        const market = record(marketValue);
        const summary = mapSummary(listed as unknown as JsonObject, market) ?? listed;
        return {
          ...applySessionChange(summary, sparkline),
          sparkline: sparkline.slice(-36),
        };
      });
    } catch {
      return null;
    }
  }

  async getPriceHistory(symbol: string, range: TerminalChartRange, instrumentKind: "STOCK" | "BOND" | "FUTURES" = "STOCK"): Promise<PricePoint[]> {
    const normalized = symbol.trim().toUpperCase();
    const settings: Record<TerminalChartRange, { interval: string; limit: number; durationMs: number | null }> = {
      "1D": { interval: "1m", limit: 1_500, durationMs: 24 * 60 * 60_000 },
      "1W": { interval: "15m", limit: 1_000, durationMs: 7 * 24 * 60 * 60_000 },
      "1M": { interval: "1h", limit: 800, durationMs: 30 * 24 * 60 * 60_000 },
      "3M": { interval: "1h", limit: 2_200, durationMs: 90 * 24 * 60 * 60_000 },
      "1Y": { interval: "1h", limit: 9_000, durationMs: 365 * 24 * 60 * 60_000 },
      ALL: { interval: "1h", limit: 10_000, durationMs: null },
    };
    const selected = settings[range];
    const key = `candles:${apiBaseUrl()}:${instrumentKind}:${normalized}:${range}`;
    try {
      return await cacheValue(key, CANDLE_TTL_MS, async () => {
        const futuresLimits: Record<TerminalChartRange, number> = {
          "1D": 24,
          "1W": 168,
          "1M": 720,
          "3M": 2_160,
          "1Y": 8_760,
          ALL: 10_000,
        };
        const params = new URLSearchParams({
          interval: instrumentKind === "FUTURES" ? "1h" : selected.interval,
          limit: String(instrumentKind === "FUTURES" ? futuresLimits[range] : selected.limit),
        });
        const now = Date.now();
        const startAt = selected.durationMs == null ? null : now - selected.durationMs;
        if (instrumentKind !== "FUTURES") {
          params.set("end", String(Math.floor(now / 1_000)));
          if (startAt != null) params.set("start", String(Math.floor(startAt / 1_000)));
        }
        const marketPath = instrumentKind === "BOND"
          ? `/api/v1/market/bond/${encodeURIComponent(normalized)}/candles`
        : instrumentKind === "FUTURES"
          ? `/api/v1/futures/${encodeURIComponent(normalized)}/candles`
          : `/api/v1/market/${encodeURIComponent(normalized)}/candles`;
        const raw = await fetchJson(`${marketPath}?${params}`);
        const points = parseArray(raw, "candles", "items")
          .map((entry) => {
            const candle = record(entry);
            const t = milliseconds(field(candle, "time", "timestamp", "ts", "t"));
            const close = numeric(field(candle, "close", "price", "v"));
            return t != null && close != null && close > 0 ? { t, v: close } : null;
          })
          .filter((point): point is PricePoint => point !== null)
          .sort((a, b) => a.t - b.t);
        return points.filter((point) => point.t <= now && (startAt == null || point.t >= startAt));
      });
    } catch {
      return [];
    }
  }

  private async orderQuote(input: OrderPreviewInput): Promise<JsonObject | null> {
    const params = new URLSearchParams({
      side: input.side,
      quantity: String(input.quantity),
      order_type: input.type,
    });
    if (input.type === "limit" && input.limitPrice != null) {
      params.set("limit_price", String(input.limitPrice));
    }
    try {
      const key = `order-quote:${apiBaseUrl()}:${input.symbol.toUpperCase()}:${input.side}:${input.type}:${input.quantity}:${input.limitPrice ?? ""}`;
      return await cacheValue(key, 1_000, async () => record(await fetchJson(
        `/api/v1/market/${encodeURIComponent(input.symbol.trim().toUpperCase())}/order-quote?${params}`,
      )));
    } catch {
      return null;
    }
  }

  private async bondOrderBookQuote(input: OrderPreviewInput): Promise<JsonObject | null> {
    try {
      const key = `bond-orderbook:${apiBaseUrl()}:${input.symbol.toUpperCase()}`;
      return await cacheValue(key, 1_000, async () => {
        const raw = await fetchJson(
          `/api/v1/market/bond/${encodeURIComponent(input.symbol.trim().toUpperCase())}/orderbook`,
        );
        const root = record(raw);
        const book = record(field(root, "orderbook", "data")) ?? root;
        if (!book) return null;
        const levels = parseArray(field(book, input.side === "buy" ? "asks" : "bids"), "levels", "items");
        let remaining = input.quantity;
        let fillableQuantity = 0;
        let estimatedFillCost = 0;
        let worstFillPrice: number | null = null;
        for (const entry of levels) {
          const level = record(entry);
          const price = numeric(field(level, "price"));
          const available = numeric(field(level, "quantity", "qty", "size"));
          if (price == null || price <= 0 || available == null || available <= 0 || remaining <= 0) continue;
          const quantity = Math.min(remaining, available);
          fillableQuantity += quantity;
          estimatedFillCost += quantity * price;
          remaining -= quantity;
          worstFillPrice = price;
        }
        if (fillableQuantity <= 0 || worstFillPrice == null) return null;
        return {
          estimated_fill_cost: Number(estimatedFillCost.toFixed(2)),
          worst_fill_price: worstFillPrice,
          fillable_quantity: fillableQuantity,
          depth_limited: fillableQuantity < input.quantity,
          warnings: fillableQuantity < input.quantity
            ? ["Visible bond market depth is below the requested quantity."]
            : [],
        };
      });
    } catch {
      return null;
    }
  }

  private futuresOrderBookQuote(
    input: OrderPreviewInput,
    book: JsonObject | null,
    contractSize: number,
  ): JsonObject | null {
    if (!book || !(contractSize > 0)) return null;
    const levels = parseArray(field(book, input.side === "buy" ? "asks" : "bids"), "levels", "items");
    let remaining = input.quantity;
    let fillableQuantity = 0;
    let estimatedFillCost = 0;
    let worstFillPrice: number | null = null;
    for (const entry of levels) {
      const level = record(entry);
      const price = numeric(field(level, "price"));
      const available = numeric(field(level, "quantity", "qty", "size"));
      if (price == null || price <= 0 || available == null || available <= 0 || remaining <= 0) continue;
      const quantity = Math.min(remaining, available);
      fillableQuantity += quantity;
      estimatedFillCost += quantity * price * contractSize;
      remaining -= quantity;
      worstFillPrice = price;
    }
    if (fillableQuantity <= 0 || worstFillPrice == null) return null;
    return {
      estimated_fill_cost: Number(estimatedFillCost.toFixed(2)),
      worst_fill_price: worstFillPrice,
      fillable_quantity: fillableQuantity,
      depth_limited: fillableQuantity < input.quantity,
      warnings: fillableQuantity < input.quantity
        ? ["Visible futures order-book depth is below the requested quantity."]
        : [],
    };
  }

  async previewOrder(input: OrderPreviewInput): Promise<OrderPreviewResult> {
    const normalizedInput = { ...input, symbol: input.symbol.trim().toUpperCase() };
    const instrumentKind = normalizedInput.instrumentKind === "FUTURES"
      ? "FUTURES"
      : normalizedInput.instrumentKind === "BOND" ? "BOND" : "STOCK";
    normalizedInput.instrumentKind = instrumentKind;
    const security = await this.getSecurity(normalizedInput.symbol, instrumentKind);
    const marketStatus = await this.getMarketStatus();
    const { getLocalPortfolioSnapshot, listLocalOrders } = await import("@/lib/terminal/terminal-local.service");
    const snapshot = await getLocalPortfolioSnapshot(normalizedInput.portfolioId).catch(() => null);
    const actualHolding = snapshot?.holdings.find((holding) => holding.symbol === normalizedInput.symbol
      && (holding.instrumentKind ?? "STOCK") === instrumentKind) ?? null;
    const localOrders = await listLocalOrders(normalizedInput.portfolioId).catch(() => []);
    const reservedShares = instrumentKind === "FUTURES" ? 0 : localOrders
      .filter((order) => order.symbol === normalizedInput.symbol
        && (order.instrumentKind ?? "STOCK") === instrumentKind
        && order.side === "sell"
        && (order.status === "open" || order.status === "partial"))
      .reduce((total, order) => total + Math.max(0, order.quantity - order.filledQuantity), 0);
    const availableHolding = actualHolding
      ? { ...actualHolding, quantity: instrumentKind === "FUTURES"
        ? actualHolding.quantity
        : Math.max(0, actualHolding.quantity - reservedShares) }
      : null;
    const buyingPower = snapshot?.buyingPower ?? 0;

    const base = validateOrderPreview({
      order: normalizedInput,
      security,
      marketStatus: marketStatus.status,
      buyingPower,
      holding: availableHolding,
    });
    const insufficientBuyingPower = "Insufficient buying power";
    const canRecheckMarketBuyingPower = normalizedInput.type === "market"
      && base.errors.length > 0
      && base.errors.every((error) => error.startsWith(insufficientBuyingPower));
    if (!base.ok && !canRecheckMarketBuyingPower) return base;
    if (!this.tradingAvailable) {
      return { ...base, ok: false, errors: ["TSE trading is not configured. Add the server-side trading API key."] };
    }

    const futuresContract = instrumentKind === "FUTURES" ? security?.futures : undefined;
    const futureData = instrumentKind === "FUTURES" ? await this.futuresData(normalizedInput.symbol) : null;
    if (instrumentKind === "FUTURES" && (!futuresContract?.futuresId || !(futuresContract.contractSize && futuresContract.contractSize > 0))) {
      return { ...base, ok: false, errors: ["TSE has not provided complete futures contract details."] };
    }
    const quote = instrumentKind === "BOND"
      ? await this.bondOrderBookQuote(normalizedInput)
      : instrumentKind === "FUTURES"
        ? this.futuresOrderBookQuote(normalizedInput, futureData?.book ?? null, futuresContract?.contractSize ?? 0)
        : await this.orderQuote(normalizedInput);
    if (!quote && normalizedInput.type === "market") {
      return { ...base, ok: false, errors: ["A current TSE order quote is unavailable. Please try again."] };
    }
    const quoteCost = numeric(field(quote, "estimated_fill_cost", "estimatedFillCost"));
    const worstPrice = numeric(field(quote, "worst_fill_price", "worstFillPrice"));
    const fillableQuantity = numeric(field(quote, "fillable_quantity", "fillableQuantity"));
    const futuresMultiplier = instrumentKind === "FUTURES" ? futuresContract?.contractSize ?? 1 : 1;
    const estimatedValue = normalizedInput.type === "limit"
      ? Number((normalizedInput.quantity * (normalizedInput.limitPrice ?? 0) * futuresMultiplier).toFixed(2))
      : quoteCost ?? base.estimatedValue;
    const estimatedPlatformFee = estimateTerminalTradingFee(estimatedValue);
    const reserveGross = normalizedInput.type === "market" && worstPrice != null
      ? Math.max(estimatedValue, worstPrice * normalizedInput.quantity * futuresMultiplier)
      : estimatedValue;
    let reserveAmount = Number((reserveGross + estimateTerminalTradingFee(reserveGross)).toFixed(2));
    // Re-evaluate price-dependent buying-power validation with the live quote.
    // The earlier local check used lastPrice, which may not match executable depth.
    const errors = normalizedInput.type === "market"
      ? base.errors.filter((error) => error !== insufficientBuyingPower)
      : [...base.errors];
    let buyingPowerAfter = normalizedInput.side === "buy"
      ? Number((buyingPower - reserveAmount).toFixed(2))
      : Number((buyingPower + estimatedValue - estimatedPlatformFee).toFixed(2));
    if (instrumentKind === "FUTURES") {
      const currentQuantity = availableHolding?.quantity ?? 0;
      const direction = normalizedInput.side === "buy" ? 1 : -1;
      const isClosingSide = currentQuantity !== 0 && Math.sign(currentQuantity) !== direction;
      const closedContracts = isClosingSide ? Math.min(Math.abs(currentQuantity), normalizedInput.quantity) : 0;
      const additionalContracts = normalizedInput.quantity - closedContracts;
      const releasedCollateral = availableHolding?.reservedMargin && Math.abs(currentQuantity) > 0
        ? availableHolding.reservedMargin * closedContracts / Math.abs(currentQuantity)
        : 0;
      const reservePrice = normalizedInput.type === "market"
        ? worstPrice ?? security?.lastPrice ?? 0
        : normalizedInput.side === "sell"
          ? Math.max(normalizedInput.limitPrice ?? 0, security?.lastPrice ?? 0)
          : normalizedInput.limitPrice ?? 0;
      const marginHold = additionalContracts * reservePrice * futuresMultiplier;
      const feeHold = estimateTerminalTradingFee(normalizedInput.quantity * reservePrice * futuresMultiplier);
      reserveAmount = Number((marginHold + feeHold).toFixed(2));
      if (reserveAmount > buyingPower) errors.push("Insufficient buying power for full futures collateral and fees");
      buyingPowerAfter = Number((buyingPower - reserveAmount + releasedCollateral).toFixed(2));
    } else if (normalizedInput.side === "buy" && reserveAmount > buyingPower) {
      errors.push("Insufficient buying power for this order");
    }
    if (normalizedInput.type === "market" && fillableQuantity === 0) {
      errors.push("TSE reports no available market liquidity for this order.");
    }
    if ((instrumentKind === "BOND" || instrumentKind === "FUTURES") && normalizedInput.type === "market"
      && fillableQuantity != null && fillableQuantity < normalizedInput.quantity) {
      errors.push(`Visible ${instrumentKind === "BOND" ? "bond" : "futures"} market depth is below this quantity. Use a limit order or a smaller quantity.`);
    }
    const warnings = [
      ...base.warnings,
      ...parseArray(field(quote, "warnings"), "warnings").map(text).filter((item): item is string => item !== null),
    ];
    if (
      normalizedInput.type === "market"
      && ((fillableQuantity != null && fillableQuantity < normalizedInput.quantity)
        || field(quote, "depth_limited", "depthLimited") === true)
    ) {
      warnings.push("Available market depth may result in a partial fill.");
    }
    return {
      ...base,
      ok: errors.length === 0,
      estimatedValue,
      estimatedPlatformFee,
      estimatedMarketFee: 0,
      estimatedFees: estimatedPlatformFee,
      reserveAmount,
      futuresId: futuresContract?.futuresId,
      contractSize: futuresContract?.contractSize ?? undefined,
      buyingPowerAfter,
      warnings,
      errors,
    };
  }

  async submitOrder(input: OrderPreviewInput): Promise<SubmitOrderResult> {
    if (isPaperTradingEnabled()) {
      return { ok: false, errors: ["Live TSE order submission is disabled while paper trading is enabled."], code: "unavailable" };
    }
    if (isTseDailyMaintenanceWindow()) {
      return { ok: false, errors: [TSE_DAILY_MAINTENANCE_MESSAGE], code: "validation" };
    }
    const apiKey = tradingApiKey();
    if (!apiKey) return { ok: false, errors: ["TSE trading is not configured."], code: "unavailable" };
    const clientKey = input.clientKey?.trim();
    if (!clientKey || clientKey.length > 64) {
      return { ok: false, errors: ["A valid order request ID is required."], code: "validation" };
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      return { ok: false, errors: [`${input.instrumentKind === "FUTURES" ? "Futures contract" : input.instrumentKind === "BOND" ? "Bond unit" : "Share"} quantity must be a positive whole number.`], code: "validation" };
    }
    if (input.type === "limit" && (input.limitPrice == null || !Number.isFinite(input.limitPrice) || input.limitPrice <= 0)) {
      return { ok: false, errors: ["A valid limit price is required."], code: "validation" };
    }

    try {
      const instrumentKind = input.instrumentKind === "FUTURES"
        ? "FUTURES"
        : input.instrumentKind === "BOND" ? "BOND" : "STOCK";
      const bondData = instrumentKind === "BOND" ? await this.bondData(input.symbol) : null;
      const future = instrumentKind === "FUTURES" ? await this.getSecurity(input.symbol, "FUTURES") : null;
      if (instrumentKind === "BOND" && !bondData) {
        return { ok: false, errors: ["This bond is no longer available."], code: "validation" };
      }
      const bondId = bondData ? text(field(bondData.bond, "bond_id", "bondId", "id")) : null;
      if (instrumentKind === "BOND" && !bondId) {
        return { ok: false, errors: ["TSE did not provide an ID for this bond."], code: "unavailable" };
      }
      if (instrumentKind === "FUTURES" && (!future?.futures?.futuresId || !(future.futures.contractSize && future.futures.contractSize > 0))) {
        return { ok: false, errors: ["TSE did not provide a valid futures contract ID and size."], code: "unavailable" };
      }
      const response = await fetchJson("/api/v1/orders", {
        method: "POST",
        authenticated: true,
        body: {
          instrument_type: instrumentKind === "FUTURES" ? "futures" : instrumentKind === "BOND" ? "bond" : "stock",
          ...(instrumentKind === "BOND" ? { bond_id: bondId } : {}),
          ...(instrumentKind === "FUTURES" ? { futures_id: future?.futures?.futuresId } : { symbol: input.symbol.trim().toUpperCase() }),
          side: input.side,
          order_type: input.type,
          ...(input.type === "limit" ? { limit_price: input.limitPrice } : {}),
          quantity: input.quantity,
          idempotency_key: clientKey,
          time_in_force: input.type === "market" ? "IOC" : "GTC",
        },
      });
      let snapshot = mapExternalOrder(response);
      if (!snapshot) {
        return {
          ok: false,
          errors: ["TSE accepted the request but did not return an order ID. The result is being held for reconciliation."],
          code: "pending_reconciliation",
        };
      }
      if (snapshot.status !== "open" && snapshot.filledQuantity == null) {
        const refreshed = await this.getExternalOrder(snapshot.id);
        if (!refreshed || refreshed.filledQuantity == null) {
          return {
            ok: false,
            errors: ["TSE accepted the request but its fill status is incomplete. The result is being held for reconciliation."],
            code: "pending_reconciliation",
          };
        }
        snapshot = refreshed;
      }
      const security = future ?? await this.getSecurity(input.symbol, instrumentKind);
      const contractSize = instrumentKind === "FUTURES" ? future?.futures?.contractSize ?? 1 : 1;
      const estimatedValue = input.type === "limit"
        ? Number((input.quantity * (input.limitPrice ?? 0) * contractSize).toFixed(2))
        : Number((input.quantity * (security?.lastPrice ?? 0) * contractSize).toFixed(2));
      return {
        ok: true,
        order: externalOrderRecord(snapshot, input, security?.name ?? input.symbol.toUpperCase(), estimatedValue),
      };
    } catch (error) {
      if (error instanceof TseHttpError && error.ambiguous) {
        return { ok: false, errors: [error.message], code: "pending_reconciliation" };
      }
      if (error instanceof TseHttpError && (error.status === 401 || error.status === 403)) {
        return {
          ok: false,
          errors: [input.instrumentKind === "BOND"
            ? "TSE rejected the configured key or it does not have bond trading access."
            : "TSE rejected the configured trading key."],
          code: "unavailable",
        };
      }
      return {
        ok: false,
        errors: [error instanceof TseHttpError ? error.message : "TSE rejected the order."],
        code: "validation",
      };
    }
  }

  async cancelOrder(_portfolioId: string, externalOrderId: string): Promise<CancelOrderResult> {
    const snapshot = await this.cancelExternalOrder(externalOrderId);
    if (!snapshot) return { ok: false, errors: ["TSE could not confirm the order cancellation."] };
    return {
      ok: true,
      order: {
        id: snapshot.id,
        portfolioId: _portfolioId,
        symbol: "",
        name: "",
        side: "buy",
        type: "market",
        status: snapshot.status,
        quantity: snapshot.quantity ?? 0,
        filledQuantity: snapshot.filledQuantity ?? 0,
        limitPrice: null,
        averageFillPrice: snapshot.averageFillPrice,
        estimatedValue: 0,
        fee: null,
        submittedAt: snapshot.updatedAt ?? new Date().toISOString(),
        updatedAt: snapshot.updatedAt ?? new Date().toISOString(),
        rejectReason: snapshot.rejectReason,
        instrumentKind: "STOCK",
        executionVenue: "TSE",
      },
    };
  }

  async getExternalOrder(externalOrderId: string): Promise<ExternalTseOrderSnapshot | null> {
    if (!tradingApiKey()) return null;
    try {
      const value = await fetchJson(`/api/v1/orders/${encodeURIComponent(externalOrderId)}`, { authenticated: true });
      return mapExternalOrder(value);
    } catch {
      return null;
    }
  }

  async cancelExternalOrder(externalOrderId: string): Promise<ExternalTseOrderSnapshot | null> {
    if (isPaperTradingEnabled()) {
      return null;
    }
    if (!tradingApiKey()) return null;
    try {
      const value = await fetchJson(`/api/v1/orders/${encodeURIComponent(externalOrderId)}`, {
        method: "DELETE",
        authenticated: true,
      });
      const direct = mapExternalOrder(value);
      const latest = await this.getExternalOrder(externalOrderId);
      if (latest) return latest;
      return direct?.filledQuantity != null ? direct : null;
    } catch {
      // A DELETE can race with a fill; only a follow-up read can establish the final state.
      return this.getExternalOrder(externalOrderId);
    }
  }

  async findExternalOrderByClientKey(clientKey: string): Promise<ExternalTseOrderSnapshot | null> {
    if (!tradingApiKey()) return null;
    try {
      const raw = await fetchJson("/api/v1/orders?limit=100", { authenticated: true });
      const rows = parseArray(raw, "orders", "items");
      for (const entry of rows) {
        const row = record(entry);
        const key = text(field(row, "idempotency_key", "idempotencyKey", "client_key", "clientKey", "client_order_id"));
        if (key === clientKey) return mapExternalOrder(row);
      }
      return null;
    } catch {
      return null;
    }
  }
}

export function resetRedmontTseCacheForTests() {
  cache.clear();
}
