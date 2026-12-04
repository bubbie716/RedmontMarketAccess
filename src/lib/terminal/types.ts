/** Domain types for Redmont Market Access. Local persistence and TSE market access are distinct. */

export type TerminalChartRange = "1D" | "1W" | "1M" | "3M" | "1Y" | "ALL";

export type MarketSessionStatus = "open" | "closed" | "pre_market" | "after_hours" | "holiday";

export type SecurityTradingStatus = "trading" | "halted" | "delayed" | "unavailable";

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit";
export type OrderStatus = "open" | "filled" | "cancelled" | "rejected" | "partial";

export type TerminalPortfolioOwnerTypeCode = "personal" | "business";
export type TerminalPortfolioStatusCode = "active" | "archived";
export type TerminalBusinessTypeCode =
  | "LLC"
  | "CORPORATION"
  | "SOLE_PROPRIETORSHIP";

export type TerminalBusinessAccountSummary = {
  id: string;
  legalName: string;
  description: string;
  createdAt: string;
};

export type TerminalAccountSwitcherContext = {
  activeBusinessAccountId: string | null;
  businessAccounts: TerminalBusinessAccountSummary[];
};

export type PricePoint = {
  t: number;
  v: number;
};

export type TerminalInstrumentKind = "STOCK" | "BOND" | "FUTURES" | "CRYPTO";

export type BondTerms = {
  bondId: string;
  issuer: string;
  type: string | null;
  faceValue: number | null;
  couponRate: number | null;
  couponFrequency: string | null;
  issueDate: string | null;
  maturityDate: string | null;
  callable: boolean;
  callPrice: number | null;
  callDate: string | null;
  yieldToMaturity: number | null;
  daysToMaturity: number | null;
  nextCouponDate: string | null;
  accruedInterest: number | null;
  dirtyPrice: number | null;
};

export type SecuritySummary = {
  symbol: string;
  name: string;
  lastPrice: number;
  previousClose: number;
  dayChange: number;
  dayChangePercent: number;
  volume: number;
  marketCap: number | null;
  tradingStatus: SecurityTradingStatus;
  sparkline: PricePoint[];
  /** Present on unified instrument search results; omit for stock-only TSE payloads. */
  instrumentKind?: TerminalInstrumentKind;
  bond?: BondTerms;
  futures?: FuturesContractSummary;
};

/** Read-only contract metadata returned by TSE's futures directory. */
export type FuturesContractSummary = {
  futuresId: string;
  symbol: string;
  name: string;
  expirationDate: string | null;
  status: SecurityTradingStatus;
  contractSize: number | null;
  tickSize: number | null;
  initialMarginPercent: number | null;
  maintenanceMarginPercent: number | null;
  settlementPrice: number | null;
  lastPrice?: number | null;
  markPrice?: number | null;
};

export type FuturesMarketRow = FuturesContractSummary & {
  currentPrice: number | null;
  dayChange: number | null;
  dayChangePercent: number | null;
};

export type SecurityDetail = SecuritySummary & {
  open: number;
  high: number;
  low: number;
  description: string;
  sector: string;
};

export type MarketStatusSnapshot = {
  status: MarketSessionStatus;
  label: string;
  asOf: string;
  nextOpenAt: string | null;
  nextCloseAt: string | null;
};

export type Holding = {
  symbol: string;
  name: string;
  instrumentKind?: TerminalInstrumentKind;
  contractSize?: number | null;
  reservedMargin?: number | null;
  quantity: number;
  averageCost: number;
  /** Null when live quotes are unavailable. */
  lastPrice: number | null;
  /** Null when live quotes are unavailable — never treat cost basis as live value. */
  marketValue: number | null;
  totalReturn: number | null;
  totalReturnPercent: number | null;
  realizedReturn?: number;
  dayReturn: number | null;
  dayReturnPercent: number | null;
  weightPercent: number | null;
  sparkline: PricePoint[];
};

export type PortfolioSnapshot = {
  portfolioId: string;
  /** Authoritative total cash, including cash held for open orders. */
  cashBalance: number;
  /** Cash available to place new orders after open-order reservations. */
  buyingPower: number;
  holdings: Holding[];
  /**
   * True only when holdings and performance fields come from live TSE quotes.
   * When false, totalValue may still contain the authoritative cash-only value.
   */
  valuationAvailable: boolean;
  /** Holdings value is null when valuationAvailable is false. */
  equityValue: number | null;
  /** Falls back to authoritative cash when market valuation is unavailable. */
  totalValue: number | null;
  dayChange: number | null;
  dayChangePercent: number | null;
  totalReturn: number | null;
  totalReturnPercent: number | null;
  realizedReturn?: number;
  unrealizedReturn: number | null;
  unrealizedReturnPercent: number | null;
  seriesByRange: Record<TerminalChartRange, PricePoint[]>;
};

export type TerminalPortfolioSummary = {
  id: string;
  /** Stable nine-digit reference for this persisted portfolio; absent in demos. */
  portfolioNumber?: string;
  name: string;
  ownerType: TerminalPortfolioOwnerTypeCode;
  ownerUserId: string | null;
  ownerLabel: string;
  status: TerminalPortfolioStatusCode;
  isDefault: boolean;
  /** Falls back to authoritative cash when live valuation is unavailable. */
  totalValue: number | null;
  dayChange: number | null;
  dayChangePercent: number | null;
  valuationAvailable: boolean;
  /** Total authoritative local cash, including order reservations, when loaded. */
  cashBalance: number | null;
  /** Cash available for new orders after open-order and pending-withdrawal reservations. */
  buyingPower: number | null;
  capabilities: {
    canView: boolean;
    canTrade: boolean;
    canRename: boolean;
    canArchive: boolean;
  };
};

export type WatchlistItem = {
  symbol: string;
  name: string;
  /** Null when quotes are unavailable. */
  lastPrice: number | null;
  dayChange: number | null;
  dayChangePercent: number | null;
  sparkline: PricePoint[];
  tradingStatus: SecurityTradingStatus;
  quoteAvailable: boolean;
  /** Instrument kind used to quote and open this watchlist item. */
  instrumentKind?: TerminalInstrumentKind;
};

/** Customer-safe crypto settlement fields for order presentation (never reserve internals). */
export type OrderCryptoSettlementSummary = {
  executedQuantity: string | null;
  grossTradeValue: string | null;
  /** Shown once — do not add cash-ledger fee rows on top of this. */
  totalFee: string | null;
  averageExecutionPrice: string | null;
  priceImpactPercent: string | null;
  customerCashDelta: string | null;
  walletPublicId: string | null;
};

export type OrderRecord = {
  id: string;
  portfolioId: string;
  symbol: string;
  name: string;
  side: OrderSide;
  type: OrderType;
  status: OrderStatus;
  quantity: number;
  filledQuantity: number;
  limitPrice: number | null;
  averageFillPrice: number | null;
  estimatedValue: number;
  /** Total fee actually charged across fills; null until the order has filled. */
  fee?: number | null;
  /** Redmont fee for the completed order; null until filled. */
  platformFee?: number | null;
  /** TSE pass-through fee for the completed stock order; null until filled. */
  marketFee?: number | null;
  submittedAt: string;
  updatedAt: string;
  rejectReason: string | null;
  instrumentKind?: TerminalInstrumentKind;
  executionVenue?: "TSE" | "ROBINHOOD_CRYPTO";
  cryptoSettlement?: OrderCryptoSettlementSummary | null;
};

export type OrderPreviewInput = {
  portfolioId: string;
  symbol: string;
  instrumentKind?: TerminalInstrumentKind;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  limitPrice?: number | null;
  /** Idempotency key forwarded to TSE/local order persistence. */
  clientKey?: string | null;
};

export type OrderPreviewResult = {
  ok: boolean;
  portfolioId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  limitPrice: number | null;
  estimatedValue: number;
  estimatedPlatformFee: number;
  estimatedMarketFee: number;
  estimatedFees: number;
  /** Internal maximum buying-power hold; customer fee estimates still show only the RMA fee. */
  reserveAmount?: number;
  /** TSE futures identifiers and multiplier returned by the server-side preview. */
  futuresId?: string;
  contractSize?: number;
  buyingPowerAfter: number | null;
  holdingsAfter: number | null;
  warnings: string[];
  errors: string[];
};

export type SubmitOrderResult =
  | { ok: true; order: OrderRecord }
  | {
      ok: false;
      errors: string[];
      code?:
        | "market_closed"
        | "halted"
        | "validation"
        | "unavailable"
        | "portfolio_required"
        | "pending_reconciliation";
    };

export type CancelOrderResult = { ok: true; order: OrderRecord } | { ok: false; errors: string[] };

/** Portfolio cash/security activity — persisted locally and/or synced from TSE fills. */
export type PortfolioActivityKind =
  | "cash_deposit"
  | "cash_withdrawal"
  | "buy_fill"
  | "sell_fill"
  | "dividend"
  | "trading_fee"
  | "adjustment"
  | "realized_gain_loss";

export type PortfolioActivityRecord = {
  id: string;
  portfolioId: string;
  kind: PortfolioActivityKind;
  occurredAt: string;
  /** Signed cash delta for this event (buys negative, sells/deposits positive). */
  amount: number;
  symbol: string | null;
  quantity: number | null;
  price: number | null;
  orderId: string | null;
  description: string;
  /** Running cash after this event (when provided). */
  cashAfter: number | null;
};

export type HomeCashActivityRecord = {
  id: string;
  portfolioId: string;
  portfolioName: string;
  kind: "deposit" | "withdrawal_request" | "transfer";
  occurredAt: string;
  amountCents: number;
  status: "PENDING" | "PAID" | "REJECTED" | "CANCELLED" | null;
  transferDirection?: "in" | "out";
  description?: string;
};

export type TerminalCashFlowRecord = {
  id: string;
  kind: "deposit" | "withdrawal_request" | "transfer";
  occurredAt: string;
  amountCents: number;
  status: "PENDING" | "PAID" | "REJECTED" | "CANCELLED" | null;
  canCancel?: boolean;
  transferDirection?: "in" | "out";
  description?: string;
};

export type HomePendingWithdrawalRequest = {
  id: string;
  portfolioId: string;
  portfolioName: string;
  amountCents: number;
  createdAt: string;
  canCancel: boolean;
};

export type HomeDashboard = {
  marketStatus: MarketStatusSnapshot;
  marketDataAvailable: boolean;
  /** Null when valuation is unavailable — do not display as $0.00. */
  combinedValue: number | null;
  combinedDayChange: number | null;
  combinedDayChangePercent: number | null;
  portfolios: TerminalPortfolioSummary[];
  watchlistPreview: WatchlistItem[];
  movers: { gainers: SecuritySummary[]; losers: SecuritySummary[] };
  recentOrders: OrderRecord[];
};

/** TSE adapter modes. `mock` is retained only for explicit UI Lab / test doubles. */
export type TseDataSourceMode = "unavailable" | "live" | "mock";

export type TseClientContext = {
  userId: string;
};

/** TSE order state used only by the server-side local-ledger reconciler. */
export type ExternalTseOrderSnapshot = {
  id: string;
  status: OrderStatus;
  quantity: number | null;
  filledQuantity: number | null;
  averageFillPrice: number | null;
  rejectReason: string | null;
  updatedAt: string | null;
};

/**
 * External TSE market and execution interface.
 * Local portfolio/order/watchlist persistence is NOT part of this interface.
 */
export interface TseMarketClient {
  readonly mode: TseDataSourceMode;
  readonly tradingAvailable?: boolean;
  getMarketStatus(): Promise<MarketStatusSnapshot>;
  listSecurities(query?: string, instrumentKind?: "STOCK" | "BOND"): Promise<SecuritySummary[]>;
  listFutures?(query?: string): Promise<FuturesContractSummary[]>;
  getSecurity(symbol: string, instrumentKind?: "STOCK" | "BOND" | "FUTURES"): Promise<SecurityDetail | null>;
  getQuote(symbol: string, instrumentKind?: "STOCK" | "BOND" | "FUTURES"): Promise<SecuritySummary | null>;
  getPriceHistory(symbol: string, range: TerminalChartRange, instrumentKind?: "STOCK" | "BOND" | "FUTURES"): Promise<PricePoint[]>;
  previewOrder(input: OrderPreviewInput): Promise<OrderPreviewResult>;
  submitOrder(input: OrderPreviewInput): Promise<SubmitOrderResult>;
  cancelOrder(portfolioId: string, orderId: string): Promise<CancelOrderResult>;
  getExternalOrder?(externalOrderId: string): Promise<ExternalTseOrderSnapshot | null>;
  cancelExternalOrder?(externalOrderId: string): Promise<ExternalTseOrderSnapshot | null>;
  findExternalOrderByClientKey?(clientKey: string): Promise<ExternalTseOrderSnapshot | null>;
}

/** @deprecated Prefer TseMarketClient — kept as alias during migration of call sites. */
export type TseClient = TseMarketClient;
