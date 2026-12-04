import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SecurityChart } from "@/components/terminal/portfolio-chart";
import { MoneyValue, PriceChange } from "@/components/terminal/money-value";
import { SecurityStatusBadge } from "@/components/terminal/market-status";
import { OrderTicket } from "@/components/terminal/order-ticket";
import { MobileOrderEntry } from "@/components/terminal/mobile-order-entry";
import { MobileTradeActionBar } from "@/components/terminal/mobile-trade-action-bar";
import { ScheduleTradeSheet } from "@/components/terminal/schedule-trade-sheet";
import { TerminalUnavailableState } from "@/components/terminal/terminal-app-shell";
import { SecurityPortfolioPicker } from "@/components/terminal/security-portfolio-picker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  addTerminalWatchlistSymbol,
  fetchTerminalSecurity,
  fetchTerminalSecurityLiveQuote,
  removeTerminalWatchlistSymbol,
} from "@/lib/terminal/terminal.functions";
import { isTerminalCryptoSymbol } from "@/lib/terminal/crypto/crypto-symbols";
import {
  formatCompactVolume,
  formatMarketCap,
  formatTerminalMoney,
  formatTerminalPrice,
} from "@/lib/terminal/format";
import {
  formatPortfolioTicketLabel,
  tradeBlockReason,
  type SecurityPortfolioOption,
} from "@/lib/terminal/security-portfolio-picker";
import type { OrderSide, PricePoint, TerminalChartRange } from "@/lib/terminal/types";
import { useOrderTicketDraft } from "@/hooks/use-order-ticket-draft";
import { closeThenRun } from "@/lib/ui/close-then-run";
import { focusDialogCloseButton } from "@/lib/ui/focus-dialog-close";
import { cn } from "@/lib/utils";
import { refreshMutationRouteData } from "@/lib/router/post-mutation-refresh";
import { RoutePendingFallback } from "@/components/ui/route-pending-fallback";
import {
  buildChartBucketsForRange,
  getChartRangeChangeFromBuckets,
} from "@/lib/account/portfolio-chart-series";

type StockSecurityLoaderData = Awaited<ReturnType<typeof fetchTerminalSecurity>> & {
  kind: "stocks" | "bonds" | "cfuts";
  paperTradingEnabled?: boolean;
};
type SecurityLoaderData = StockSecurityLoaderData | { kind: "unavailable"; mode: "unavailable" };
type InstrumentSearch = "stocks" | "bonds" | "cfuts" | "crypto" | undefined;

const LIVE_QUOTE_INTERVAL_MS = 5_000;
const CHART_BUCKET_MS: Record<TerminalChartRange, number> = {
  "1D": 60_000,
  "1W": 15 * 60_000,
  "1M": 60 * 60_000,
  "3M": 24 * 60 * 60_000,
  "1Y": 24 * 60 * 60_000,
  ALL: 7 * 24 * 60 * 60_000,
};
const CHART_RANGE_MS: Partial<Record<TerminalChartRange, number>> = {
  "1D": 24 * 60 * 60_000,
  "1W": 7 * 24 * 60 * 60_000,
  "1M": 30 * 24 * 60 * 60_000,
  "3M": 90 * 24 * 60 * 60_000,
  "1Y": 365 * 24 * 60 * 60_000,
};

function withLivePricePoint(
  series: PricePoint[],
  price: number,
  range: TerminalChartRange,
  asOf: number,
): PricePoint[] {
  const points = [...series];
  const bucketSize = CHART_BUCKET_MS[range];
  const bucketTime = Math.floor(asOf / bucketSize) * bucketSize;
  const last = points.at(-1);

  if (last && last.t >= bucketTime) {
    points[points.length - 1] = { t: last.t, v: price };
  } else {
    points.push({ t: bucketTime, v: price });
  }

  const rangeDuration = CHART_RANGE_MS[range];
  if (rangeDuration == null) return points;
  const cutoff = asOf - rangeDuration;
  return points.filter((point) => point.t >= cutoff);
}

export const Route = createFileRoute("/terminal/security/$symbol")({
  validateSearch: (search: Record<string, unknown>) => ({
    range:
      typeof search.range === "string" &&
      ["1D", "1W", "1M", "3M", "1Y", "ALL"].includes(search.range)
        ? (search.range as TerminalChartRange)
        : ("1D" as TerminalChartRange),
    portfolioId: typeof search.portfolioId === "string" ? search.portfolioId : undefined,
    instrument:
      search.instrument === "crypto" || search.instrument === "stocks" || search.instrument === "bonds" || search.instrument === "cfuts"
        ? (search.instrument as "stocks" | "bonds" | "cfuts" | "crypto")
        : undefined,
  }),
  loaderDeps: ({ search }) => ({
    portfolioId: search.portfolioId,
    instrument: search.instrument as InstrumentSearch,
  }),
  loader: async ({ params, deps }): Promise<SecurityLoaderData> => {
    const symbol = params.symbol.trim().toUpperCase();
    if (deps.instrument === "crypto" || isTerminalCryptoSymbol(symbol)) throw notFound();
    const instrumentKind = deps.instrument === "bonds" ? "BOND" : deps.instrument === "cfuts" ? "FUTURES" : "STOCK";
    const securityData = await fetchTerminalSecurity({
      data: { symbol, portfolioId: deps.portfolioId, instrumentKind },
    });
    if (securityData.mode === "unavailable") return { kind: "unavailable", mode: "unavailable" };
    if (!securityData.security) throw notFound();
    return { kind: deps.instrument === "bonds" ? "bonds" : deps.instrument === "cfuts" ? "cfuts" : "stocks", ...securityData };
  },
  head: ({ loaderData, params }) => ({
    meta: [
      {
        title: `${loaderData && loaderData.kind !== "unavailable" && loaderData.security ? loaderData.security.symbol : params.symbol.toUpperCase()} — Redmont Market Access`,
      },
    ],
  }),
  pendingComponent: () => <RoutePendingFallback label="Loading security" page="security" />,
  component: TerminalSecurityPage,
});

function TerminalSecurityPage() {
  const data = Route.useLoaderData();
  if (data.kind === "unavailable" || data.mode === "unavailable") {
    return <TerminalUnavailableState />;
  }
  return <InstrumentSecurityPage data={data} />;
}

function InstrumentSecurityPage({ data }: { data: StockSecurityLoaderData }) {
  const { range } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const addWatch = useServerFn(addTerminalWatchlistSymbol);
  const removeWatch = useServerFn(removeTerminalWatchlistSymbol);
  const liveQuoteFn = useServerFn(fetchTerminalSecurityLiveQuote);
  const [watchBusy, setWatchBusy] = useState(false);
  const [isOnWatchlist, setIsOnWatchlist] = useState(data.onWatchlist);
  const [watchError, setWatchError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [orderSheetOpen, setOrderSheetOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [liveSecurity, setLiveSecurity] = useState(data.security);
  const [liveQuoteUpdatedAt, setLiveQuoteUpdatedAt] = useState<number | null>(null);
  const lastPickerTriggerRef = useRef<HTMLElement | null>(null);
  const pendingTradeFocusSideRef = useRef<OrderSide | null>(null);
  const suppressOrderSheetCloseRef = useRef(false);
  const positionHeadingId = useId();
  const draft = useOrderTicketDraft(liveSecurity?.lastPrice ?? data.security?.lastPrice ?? 0);

  useEffect(() => {
    setLiveSecurity(data.security);
    setLiveQuoteUpdatedAt(null);
  }, [data.security]);

  useEffect(() => {
    setIsOnWatchlist(data.onWatchlist);
    setWatchError(null);
  }, [data.onWatchlist, data.security?.symbol]);

  useEffect(() => {
    const symbol = data.security?.symbol;
    if (data.mode !== "live" || !symbol) return;

    let stopped = false;
    let inFlight = false;
    let timer: number | undefined;

    const scheduleNext = () => {
      timer = window.setTimeout(poll, LIVE_QUOTE_INTERVAL_MS);
    };

    const poll = async () => {
      if (stopped || inFlight) return;
      timer = undefined;
      if (document.visibilityState !== "visible") {
        scheduleNext();
        return;
      }
      inFlight = true;
      try {
        const quote = await liveQuoteFn({ data: { symbol, instrumentKind: data.kind === "bonds" ? "BOND" : data.kind === "cfuts" ? "FUTURES" : "STOCK" } });
        if (!stopped && quote) {
          setLiveSecurity((current) => current ? { ...current, ...quote } : current);
          setLiveQuoteUpdatedAt(Date.now());
        }
      } catch {
        // Keep the latest displayed quote if a refresh temporarily fails.
      } finally {
        inFlight = false;
        if (!stopped) scheduleNext();
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible" || inFlight) return;
      if (timer !== undefined) window.clearTimeout(timer);
      void poll();
    };

    scheduleNext();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [data.kind, data.mode, data.security?.symbol, liveQuoteFn]);

  useEffect(() => {
    if (orderSheetOpen) return;
    const side = pendingTradeFocusSideRef.current;
    if (!side) return;
    pendingTradeFocusSideRef.current = null;
    const id = window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-trade-side="${side}"]`)
        ?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [orderSheetOpen]);

  const security = liveSecurity ?? data.security;
  const chartAsOf = useMemo(
    () => new Date(),
    [data.historyByRange, liveQuoteUpdatedAt, range, security?.lastPrice],
  );
  const liveHistoryByRange = useMemo<Record<TerminalChartRange, PricePoint[]>>(() => {
    if (!security) return data.historyByRange;
    const asOf = liveQuoteUpdatedAt ?? chartAsOf.getTime();
    return {
      ...data.historyByRange,
      [range]: withLivePricePoint(
        data.historyByRange[range] ?? [],
        security.lastPrice,
        range,
        asOf,
      ),
    };
  }, [chartAsOf, data.historyByRange, liveQuoteUpdatedAt, range, security]);
  const selectedChartSeries = liveHistoryByRange[range] ?? [];
  const selectedPeriodReturn = useMemo(() => {
    const currentValue = security?.lastPrice;
    if (currentValue == null) return { amount: null, percent: null };
    const chartPoints = selectedChartSeries.map(({ t, v }) => ({ t, at: t, v }));
    const buckets = buildChartBucketsForRange(
      chartPoints,
      range,
      chartAsOf,
      currentValue,
    );
    return getChartRangeChangeFromBuckets(buckets);
  }, [chartAsOf, range, security?.lastPrice, selectedChartSeries]);

  if (!security) {
    return (
      <div className="rounded-lg border border-[var(--terminal-border)] px-4 py-10 text-center">
        <h1 className="text-[20px] font-medium">Unknown symbol</h1>
        <p className="mt-2 text-[13px] text-[var(--terminal-muted)]">
          We could not find a security for this symbol.
        </p>
      </div>
    );
  }

  const marketClosed =
    data.marketStatus.status === "closed" || data.marketStatus.status === "holiday";
  const portfolios = data.portfolios as SecurityPortfolioOption[];
  const portfolioId = data.selectedPortfolio?.id ?? null;
  const portfolioLabel = formatPortfolioTicketLabel(data.selectedPortfolio);
  const selectedOption = portfolios.find((p) => p.id === portfolioId) ?? null;
  const blockedReason = selectedOption ? tradeBlockReason(selectedOption) : null;

  function openPicker() {
    const active = document.activeElement;
    lastPickerTriggerRef.current =
      active instanceof HTMLElement ? active : null;
    suppressOrderSheetCloseRef.current = true;
    setPickerOpen(true);
  }

  function restorePickerTriggerFocus() {
    const trigger = lastPickerTriggerRef.current;
    if (trigger && trigger.isConnected) {
      trigger.focus({ preventScroll: true });
    }
    suppressOrderSheetCloseRef.current = false;
  }

  function selectPortfolio(nextId: string) {
    closeThenRun(
      () => setPickerOpen(false),
      () => {
        void navigate({
          search: (prev) => ({
            ...prev,
            portfolioId: nextId,
          }),
        });
      },
    );
  }

  function setChartRange(next: TerminalChartRange) {
    void navigate({
      search: (prev) => ({
        ...prev,
        range: next,
      }),
      replace: true,
      resetScroll: false,
    });
  }

  function openOrderSheet(side: OrderSide) {
    pendingTradeFocusSideRef.current = side;
    draft.setSide(side);
    setOrderSheetOpen(true);
  }

  const ticketProps = {
    security,
    buyingPower: data.buyingPower,
    position: data.position,
    mode: data.mode,
    marketClosed,
    marketStatus: data.marketStatus.status,
    portfolioId,
    portfolioLabel,
    canTradeSelected: !blockedReason,
    tradeBlockedReason: blockedReason,
    onRequestPortfolioChange: openPicker,
    onSubmitted: () => {
      setOrderSheetOpen(false);
      void refreshMutationRouteData(router, "terminal");
    },
    draft,
  };

  return (
    <div className="space-y-5 pb-[calc(7.75rem+env(safe-area-inset-bottom,0px))] max-[359px]:space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8 lg:space-y-0 lg:pb-0">
      <div className="space-y-5 max-[359px]:space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2 max-[359px]:gap-1.5 sm:gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[24px] font-medium tracking-tight max-[359px]:text-[20px] sm:text-[34px]">
                {security.symbol}
              </h1>
              <SecurityStatusBadge status={security.tradingStatus} />
            </div>
            <p className="mt-0.5 truncate text-[13px] text-[var(--terminal-muted)] max-[359px]:text-[12px]">
              {security.name}
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-2 max-[359px]:mt-1.5 sm:gap-3">
              <MoneyValue value={security.lastPrice} asPrice size="lg" animateOnChange />
              <PriceChange
                amount={selectedPeriodReturn.amount}
                percent={selectedPeriodReturn.percent}
                metricLabel={`${range} return`}
              />
            </div>
            {data.mode === "live" ? (
              <p className="mt-1 text-[10px] text-[var(--terminal-muted)]">
                Latest price refreshes every 5 seconds
              </p>
            ) : null}
          </div>
          {data.kind === "stocks" ? (
            <div className="flex flex-col items-end gap-2">
              <button
                type="button"
                disabled={watchBusy}
                onClick={() => {
                  const nextWatchlistState = !isOnWatchlist;
                  setWatchBusy(true);
                  setWatchError(null);
                  setIsOnWatchlist(nextWatchlistState);
                  void (
                    nextWatchlistState
                      ? addWatch({ data: security.symbol })
                      : removeWatch({ data: security.symbol })
                  )
                    .then(() => {
                      void refreshMutationRouteData(router, "terminal").catch(() => undefined);
                    })
                    .catch(() => {
                      setIsOnWatchlist(!nextWatchlistState);
                      setWatchError("Could not update your watchlist. Please try again.");
                    })
                    .finally(() => setWatchBusy(false));
                }}
                className="min-h-11 rounded-md border border-[var(--terminal-border)] px-3 text-[12px] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]"
              >
                <span className="max-[359px]:hidden">
                  {isOnWatchlist ? "Remove from Watchlist" : "Add to Watchlist"}
                </span>
                <span className="min-[360px]:hidden">
                  {isOnWatchlist ? "Remove" : "Watch"}
                </span>
              </button>
              {watchError ? (
                <p role="alert" className="max-w-48 text-right text-[11px] text-[var(--terminal-red)]">
                  {watchError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <SecurityChart
          seriesByRange={liveHistoryByRange}
          range={range}
          onRangeChange={setChartRange}
          currentValue={security.lastPrice}
          chartAsOf={chartAsOf}
          showSelectedPeriod={false}
          className="max-[359px]:space-y-1"
          formatValue={formatTerminalPrice}
          formatDelta={formatTerminalPrice}
        />

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {data.kind === "bonds" && security.bond ? (
            <>
              <Stat label="Coupon" value={formatBondPercent(security.bond.couponRate)} />
              <Stat label="Yield to maturity" value={formatBondPercent(security.bond.yieldToMaturity)} />
              <Stat label="Maturity" value={security.bond.maturityDate ?? "—"} />
              <Stat label="Face value" value={formatMaybeMoney(security.bond.faceValue)} />
              <Stat label="Next coupon" value={security.bond.nextCouponDate ?? "—"} />
              <Stat label="Accrued interest" value={formatMaybeMoney(security.bond.accruedInterest)} />
            </>
          ) : (
            <>
              <Stat label="Open" value={formatTerminalMoney(security.open)} />
              <Stat label="High" value={formatTerminalMoney(security.high)} />
              <Stat label="Low" value={formatTerminalMoney(security.low)} />
              <Stat label="Prev close" value={formatTerminalMoney(security.previousClose)} />
              <Stat label="Volume" value={formatCompactVolume(security.volume)} />
              <Stat label="Market cap" value={formatMarketCap(security.marketCap)} />
            </>
          )}
        </dl>

        <section
          className="rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-4"
          aria-labelledby={positionHeadingId}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2
                id={positionHeadingId}
                className="text-[13px] text-[var(--terminal-muted)]"
              >
                Your position
              </h2>
              <button
                type="button"
                onClick={openPicker}
                className="mt-1 min-h-11 rounded-sm text-left text-[13px] font-medium text-[var(--terminal-text)] outline-none hover:underline focus-visible:ring-1 focus-visible:ring-[var(--terminal-green)]/40"
                aria-haspopup="dialog"
                aria-label={
                  portfolioLabel
                    ? `Position portfolio: ${portfolioLabel}. Change portfolio.`
                    : "Choose a portfolio to view your position"
                }
              >
                {portfolioLabel ?? "Choose a portfolio"}
              </button>
            </div>
          </div>
          {data.position ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label={data.kind === "cfuts" ? data.position.quantity < 0 ? "Short contracts" : "Long contracts" : data.kind === "bonds" ? "Units" : "Shares"}
                value={String(Math.abs(data.position.quantity))}
              />
              <Stat label="Avg cost" value={formatTerminalMoney(data.position.averageCost)} />
              <Stat
                label="Market value"
                value={
                  data.position.marketValue == null
                    ? "—"
                    : formatTerminalMoney(data.position.marketValue)
                }
              />
              <Stat
                label="Total return"
                value={
                  data.position.totalReturn == null ||
                  data.position.totalReturnPercent == null
                    ? "—"
                    : `${formatTerminalMoney(data.position.totalReturn, { signed: true })} (${data.position.totalReturnPercent.toFixed(2)}%)`
                }
              />
            </div>
          ) : (
            <p className="mt-3 text-[13px] text-[var(--terminal-muted)]">
              No position in this portfolio
            </p>
          )}
        </section>

        <section>
          <h2 className="text-[15px] font-medium">About</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
            {security.description}
          </p>
          <p className="mt-2 text-[12px] text-[var(--terminal-muted)]">
            {data.kind === "bonds" ? "Bond type" : data.kind === "cfuts" ? "Instrument" : "Sector"} · {data.kind === "cfuts" ? "CFUT" : security.sector}
          </p>
        </section>
      </div>

      <aside className="hidden lg:sticky lg:top-20 lg:block space-y-2">
        <OrderTicket {...ticketProps} />
        {(data.kind === "stocks" || data.kind === "bonds" || data.kind === "cfuts") && portfolioId && !blockedReason ? (
          <button
            type="button"
            className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] px-3 text-[13px] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]"
            onClick={() => setScheduleOpen(true)}
          >
            Schedule buy
          </button>
        ) : null}
      </aside>

      <MobileOrderEntry
        className="lg:hidden"
        open={orderSheetOpen}
        onOpenChange={(open) => {
          if (!open && (pickerOpen || suppressOrderSheetCloseRef.current)) return;
          setOrderSheetOpen(open);
        }}
        onTrade={openOrderSheet}
        ticketProps={ticketProps}
      />

      {portfolioId && data.selectedPortfolio ? (
        <ScheduleTradeSheet
          disabled={Boolean(data.paperTradingEnabled)}
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          portfolioId={portfolioId}
          portfolioName={data.selectedPortfolio.name}
          symbol={security.symbol}
          instrumentKind={security.instrumentKind === "BOND" || security.instrumentKind === "FUTURES" ? security.instrumentKind : "STOCK"}
          instrumentDateLimit={security.instrumentKind === "BOND" ? security.bond?.maturityDate : security.instrumentKind === "FUTURES" ? security.futures?.expirationDate : null}
          onCreated={() => {
            void refreshMutationRouteData(router, "terminal");
          }}
        />
      ) : null}

      <SecurityPortfolioPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onCloseAutoFocus={() => {
          restorePickerTriggerFocus();
        }}
        portfolios={portfolios}
        selectedId={portfolioId}
        securitySymbol={security.symbol}
        onSelect={selectPortfolio}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-[var(--terminal-border)] px-3 py-2.5">
      <dt className="text-[11px] text-[var(--terminal-muted)]">{label}</dt>
      <dd className="mt-1 text-[13px] tabular-nums">{value}</dd>
    </div>
  );
}

function formatBondPercent(value: number | null | undefined): string {
  return value == null ? "—" : `${value.toFixed(2)}%`;
}

function formatMaybeMoney(value: number | null | undefined): string {
  return value == null ? "—" : formatTerminalMoney(value);
}
