import type { ReactNode } from "react";
import { createFileRoute, Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OrdersList, OrderStatusBadge } from "@/components/terminal/orders-list";
import { CashFlowList } from "@/components/terminal/cash-flow-list";
import { MoneyValue } from "@/components/terminal/money-value";
import { PortfolioSwitcher } from "@/components/terminal/portfolio-switcher";
import { ScheduleTradeSheet } from "@/components/terminal/schedule-trade-sheet";
import {
  cancelScheduledTradeFn,
  fetchScheduledTradeDetailFn,
  fetchScheduledTradesFn,
  pauseScheduledTradeFn,
  resumeScheduledTradeFn,
} from "@/lib/terminal/scheduled-trade.functions";
import {
  cancelTerminalOrder,
  fetchTerminalOrders,
} from "@/lib/terminal/terminal.functions";
import { fetchTerminalCashFlowFn } from "@/lib/terminal/cash-management.functions";
import { filterOrders } from "@/lib/terminal/market-filters";
import type { ScheduledTradeInstructionRow } from "@/lib/terminal/scheduled-trade-types";
import { scheduledTradeFrequencyLabel } from "@/lib/terminal/scheduled-trade-copy";
import { TERMINAL_TRADING_FEE_LABEL } from "@/lib/terminal/trading-fees";
import type {
  OrderRecord,
  TerminalCashFlowRecord,
} from "@/lib/terminal/types";
import { formatActivityDateTime } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";
import { RoutePendingFallback } from "@/components/ui/route-pending-fallback";
import { refreshMutationRouteData } from "@/lib/router/post-mutation-refresh";

const ORDER_STATUSES = ["all", "open", "filled", "cancelled", "rejected", "partial"] as const;
const ORDER_SIDES = ["all", "buy", "sell"] as const;
const TABS = ["orders", "scheduled", "cash-flow"] as const;
const TAB_LABELS: Record<(typeof TABS)[number], string> = {
  orders: "Orders",
  scheduled: "Scheduled",
  "cash-flow": "Cash flow",
};

type OrdersStatusFilter = (typeof ORDER_STATUSES)[number];
type OrdersSideFilter = (typeof ORDER_SIDES)[number];
type OrdersTab = (typeof TABS)[number];

function parseStatus(value: unknown): OrdersStatusFilter {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value)
    ? (value as OrdersStatusFilter)
    : "all";
}

function parseSide(value: unknown): OrdersSideFilter {
  return typeof value === "string" && (ORDER_SIDES as readonly string[]).includes(value)
    ? (value as OrdersSideFilter)
    : "all";
}

function parseTab(value: unknown): OrdersTab {
  return (TABS as readonly unknown[]).includes(value) ? (value as OrdersTab) : "orders";
}

export type TerminalOrdersSearch = {
  portfolioId?: string;
  status: OrdersStatusFilter;
  side: OrdersSideFilter;
  tab?: OrdersTab;
  instructionId?: string;
  openSchedule?: boolean;
  scheduleSymbol?: string;
};

type TerminalOrdersSearchPatch = Partial<Omit<TerminalOrdersSearch, "instructionId">> & {
  instructionId?: string | null;
};

export const Route = createFileRoute("/terminal/orders")({
  validateSearch: (search: Record<string, unknown>): TerminalOrdersSearch => ({
    portfolioId: typeof search.portfolioId === "string" ? search.portfolioId : undefined,
    status: parseStatus(search.status),
    side: parseSide(search.side),
    tab: parseTab(search.tab),
    instructionId: typeof search.instructionId === "string" ? search.instructionId : undefined,
    openSchedule: search.openSchedule === true || search.openSchedule === "true",
    scheduleSymbol: typeof search.scheduleSymbol === "string" ? search.scheduleSymbol : undefined,
  }),
  loaderDeps: ({ search }) => ({
    portfolioId: search.portfolioId,
    tab: search.tab ?? "orders",
    instructionId: search.instructionId,
  }),
  loader: async ({ deps }) => {
    const orders = await fetchTerminalOrders({ data: { portfolioId: deps.portfolioId } });
    const paperTradingEnabled = "paperTradingEnabled" in orders && orders.paperTradingEnabled;
    const [scheduled, cashFlow] = await Promise.all([
      (deps.tab === "scheduled" || deps.instructionId)
        ? fetchScheduledTradesFn({ data: deps.portfolioId })
        : Promise.resolve([] as ScheduledTradeInstructionRow[]),
      deps.tab === "cash-flow"
        ? fetchTerminalCashFlowFn({ data: { portfolioId: deps.portfolioId } })
        : Promise.resolve([] as TerminalCashFlowRecord[]),
    ]);
    const scheduledDetail = deps.instructionId
      ? await fetchScheduledTradeDetailFn({ data: deps.instructionId }).catch(() => null)
      : null;
    return { ...orders, paperTradingEnabled, scheduled, scheduledDetail, cashFlow };
  },
  pendingComponent: () => <RoutePendingFallback label="Loading activity" page="activity" />,
  head: () => ({ meta: [{ title: "Activity — Redmont Market Access" }] }),
  component: TerminalActivityPage,
});

function TerminalActivityPage() {
  const {
    mode,
    paperTradingEnabled,
    orders,
    portfolios,
    selectedPortfolio,
    scheduled,
    scheduledDetail,
    cashFlow,
  } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const cancelFn = useServerFn(cancelTerminalOrder);
  const pauseFn = useServerFn(pauseScheduledTradeFn);
  const resumeFn = useServerFn(resumeScheduledTradeFn);
  const cancelScheduleFn = useServerFn(cancelScheduledTradeFn);
  const [selected, setSelected] = useState<OrderRecord | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleSymbol, setScheduleSymbol] = useState("RDMH");
  const dedicatedScheduledDetail = useRouterState({
    select: (state) => state.location.pathname.startsWith("/terminal/orders/scheduled/"),
  });
  const tab = search.tab ?? "orders";
  const status = search.status;
  const side = search.side;

  useEffect(() => {
    if (!search.openSchedule || tab !== "scheduled" || !selectedPortfolio) return;
    setScheduleSymbol(search.scheduleSymbol?.trim().toUpperCase() || "RDMH");
    setScheduleOpen(true);
    void navigate({
      search: (prev) => ({ ...prev, openSchedule: undefined, scheduleSymbol: undefined }),
      replace: true,
    });
  }, [navigate, search.openSchedule, search.scheduleSymbol, selectedPortfolio, tab]);

  const customerOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.instrumentKind !== "CRYPTO" && order.executionVenue !== "ROBINHOOD_CRYPTO",
      ),
    [orders],
  );
  const customerScheduled = useMemo(
    () => scheduled.filter((row) => row.instrumentKind !== "CRYPTO"),
    [scheduled],
  );
  const filtered = useMemo(
    () => filterOrders(customerOrders, { status, side }),
    [customerOrders, status, side],
  );
  const hasPendingLiveTseOrder = tab === "orders"
    && mode === "live"
    && customerOrders.some((order) =>
      order.executionVenue === "TSE" && (order.status === "open" || order.status === "partial"),
    );

  useEffect(() => {
    if (!hasPendingLiveTseOrder) return;
    const intervalId = window.setInterval(() => {
      void router.invalidate();
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [hasPendingLiveTseOrder, router]);

  useEffect(() => {
    if (!selected) return;
    const latest = customerOrders.find((order) => order.id === selected.id);
    if (
      latest
      && (latest.status !== selected.status
        || latest.filledQuantity !== selected.filledQuantity
        || latest.updatedAt !== selected.updatedAt)
    ) {
      setSelected(latest);
    }
  }, [customerOrders, selected]);

  if (dedicatedScheduledDetail) return <Outlet />;

  function updateSearch(patch: TerminalOrdersSearchPatch) {
    void navigate({
      search: (prev) => ({
        portfolioId: patch.portfolioId !== undefined ? patch.portfolioId : prev.portfolioId,
        status: patch.status ?? prev.status ?? "all",
        side: patch.side ?? prev.side ?? "all",
        tab: patch.tab ?? prev.tab ?? "orders",
        instructionId:
          patch.instructionId === null
            ? undefined
            : patch.instructionId !== undefined
              ? patch.instructionId
              : prev.instructionId,
      }),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-medium tracking-tight">Activity</h1>
          <p className="mt-1 text-[13px] text-[var(--terminal-muted)]">
            {tab === "scheduled"
              ? "Scheduled and recurring buy orders"
              : tab === "cash-flow"
                ? "Deposits, withdrawals, and portfolio transfers"
                : "Open, filled, cancelled, and rejected orders"}
            {selectedPortfolio ? ` for ${selectedPortfolio.name}` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedPortfolio && tab === "scheduled" ? (
            <button
              type="button"
              className="rounded-md border border-[var(--terminal-border)] px-3 py-2 text-[12px] min-h-11"
              onClick={() => {
                setScheduleSymbol("RDMH");
                setScheduleOpen(true);
              }}
            >
              Schedule buy
            </button>
          ) : null}
          <PortfolioSwitcher
            portfolios={portfolios}
            selectedId={selectedPortfolio?.id ?? null}
            onSelect={(id) => updateSearch({ portfolioId: id })}
            onCreated={(p) => updateSearch({ portfolioId: p.id })}
          />
        </div>
      </div>

      <div className="flex gap-2">
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => updateSearch({ tab: value, instructionId: null })}
            className={cn(
              "rounded-md px-3 py-2 text-[12px] min-h-11",
              tab === value
                ? "bg-[var(--terminal-surface-2)] text-[var(--terminal-text)]"
                : "text-[var(--terminal-muted)]",
            )}
          >
            {TAB_LABELS[value]}
          </button>
        ))}
      </div>

      {tab === "orders" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <FilterGroup
              label="Status"
              value={status}
              options={["all", "open", "filled", "cancelled", "rejected"]}
              onChange={(v) => updateSearch({ status: v as OrdersStatusFilter })}
            />
            <FilterGroup
              label="Side"
              value={side}
              options={["all", "buy", "sell"]}
              onChange={(v) => updateSearch({ side: v as OrdersSideFilter })}
            />
          </div>

          <OrdersList
            orders={filtered}
            onSelect={setSelected}
            onCancel={
              mode === "unavailable"
                ? undefined
                : (orderId) => {
                    if (!selectedPortfolio) return;
                    void cancelFn({
                      data: { portfolioId: selectedPortfolio.id, orderId },
                    }).then(() => refreshMutationRouteData(router, "terminal"));
                  }
            }
          />
        </>
      ) : tab === "scheduled" ? (
        <ScheduledTradesList
          rows={customerScheduled}
          onSelect={(id) => updateSearch({ instructionId: id })}
          onPause={(id) => void pauseFn({ data: id }).then(() => refreshMutationRouteData(router, "terminal"))}
          onResume={(id) => void resumeFn({ data: id }).then(() => refreshMutationRouteData(router, "terminal"))}
          onCancel={(id) => void cancelScheduleFn({ data: id }).then(() => refreshMutationRouteData(router, "terminal"))}
        />
      ) : (
        <CashFlowList records={cashFlow} />
      )}

      {selectedPortfolio && tab === "scheduled" ? (
        <ScheduleTradeSheet
          disabled={Boolean(paperTradingEnabled)}
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          portfolioId={selectedPortfolio.id}
          portfolioName={selectedPortfolio.name}
          symbol={scheduleSymbol}
          allowSymbolEdit
          onCreated={() => refreshMutationRouteData(router, "terminal")}
        />
      ) : null}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-text)]">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {selected.symbol}
                  <OrderStatusBadge status={selected.status} />
                </DialogTitle>
                <DialogDescription className="text-[var(--terminal-muted)]">
                  {selected.name} · {selected.side} {selected.type}
                </DialogDescription>
              </DialogHeader>
              <dl className="mt-2 grid grid-cols-2 gap-3 text-[13px]">
                <Detail label="Quantity" value={String(selected.quantity)} />
                <Detail label="Filled" value={String(selected.filledQuantity)} />
                <Detail
                  label="Limit"
                  value={
                    selected.limitPrice != null ? (
                      <MoneyValue value={selected.limitPrice} asPrice size="sm" />
                    ) : (
                      "—"
                    )
                  }
                />
                <Detail
                  label="Est. value"
                  value={<MoneyValue value={selected.estimatedValue} size="sm" />}
                />
                <Detail
                  label={`RMA fee (${TERMINAL_TRADING_FEE_LABEL})`}
                  value={
                    selected.platformFee != null ? (
                      <MoneyValue value={selected.platformFee} size="sm" />
                    ) : selected.fee != null ? (
                      <MoneyValue value={selected.fee} size="sm" />
                    ) : selected.status === "open" || selected.status === "partial" ? (
                      "Charged when filled"
                    ) : (
                      "—"
                    )
                  }
                />
                <Detail label="Submitted" value={formatActivityDateTime(selected.submittedAt)} />
                <Detail label="Updated" value={formatActivityDateTime(selected.updatedAt)} />
              </dl>
              {selected.rejectReason ? (
                <p className="mt-3 text-[13px] text-[var(--terminal-red)]">
                  {selected.rejectReason}
                </p>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(search.instructionId && scheduledDetail)}
        onOpenChange={(open) => !open && updateSearch({ instructionId: null })}
      >
        <DialogContent className="border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-text)]">
          {scheduledDetail ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {scheduledDetail.side.toUpperCase()} {scheduledDetail.quantity} {scheduledDetail.symbol}
                </DialogTitle>
                <DialogDescription className="capitalize text-[var(--terminal-muted)]">
                  {scheduledDetail.status} · {scheduledDetail.scheduleType.replace("_", " ")}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-3 text-[13px]">
                <Detail label="Portfolio" value={scheduledDetail.portfolioName} />
                <Detail label="Next run" value={scheduledDetail.nextRunAt ? formatActivityDateTime(scheduledDetail.nextRunAt) : "—"} />
                <Detail label="Start" value={formatActivityDateTime(scheduledDetail.startAt)} />
                {scheduledDetail.scheduleType === "recurring" ? (
                  <Detail
                    label="Frequency"
                    value={scheduledTradeFrequencyLabel(scheduledDetail.frequency)}
                  />
                ) : null}
                <Detail label="Failures" value={String(scheduledDetail.consecutiveFailures)} />
              </dl>
              {scheduledDetail.lastFailureSummary ? (
                <p className="mt-3 text-[13px] text-[var(--terminal-red)]">
                  {scheduledDetail.lastFailureSummary}
                </p>
              ) : null}
              <Link
                to="/terminal/orders/scheduled/$instructionId"
                params={{ instructionId: scheduledDetail.id }}
                search={{ site: "terminal", status: "all", side: "all" }}
                className="mt-4 inline-block text-[13px] text-[var(--terminal-green)] transition-colors hover:underline"
              >
                View full detail
              </Link>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ScheduledTradesList({
  rows,
  onSelect,
  onPause,
  onResume,
  onCancel,
}: {
  rows: ScheduledTradeInstructionRow[];
  onSelect: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-[13px] text-[var(--terminal-muted)]">
        No scheduled trades yet. Select a portfolio and use Schedule buy to create one.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--terminal-border)] rounded-lg border border-[var(--terminal-border)]">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]">
          <button type="button" className="text-left" onClick={() => onSelect(row.id)}>
            <div className="font-medium">
              {row.side.toUpperCase()}{" "}
              {row.quantity}{" "}
              {row.instrumentKind === "FUTURES" ? "contracts" : row.instrumentKind === "BOND" ? "bond units" : "shares"}{" "}
              {row.symbol}
            </div>
            <div className="text-[var(--terminal-muted)] capitalize">
              {row.status} · {row.scheduleType.replace("_", " ")}
              {row.side === "sell" ? " · Sell scheduling removed" : ""}
              {row.nextRunAt ? ` · Next ${formatActivityDateTime(row.nextRunAt)}` : ""}
            </div>
          </button>
          <div className="flex gap-2">
            {row.status === "active" ? (
              <ActionButton label="Pause" onClick={() => onPause(row.id)} />
            ) : null}
            {row.status === "paused" && row.side === "buy" ? (
              <ActionButton label="Resume" onClick={() => onResume(row.id)} />
            ) : null}
            {["active", "paused"].includes(row.status) ? (
              <ActionButton label="Cancel" onClick={() => onCancel(row.id)} />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ActionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="rounded-md border border-[var(--terminal-border)] px-2.5 py-1.5 text-[12px] min-h-11"
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-[var(--terminal-muted)]">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}

function FilterGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={cn(
            "rounded-md px-2.5 text-[12px] capitalize min-h-11 inline-flex items-center",
            value === option
              ? "bg-[var(--terminal-surface-2)] text-[var(--terminal-text)]"
              : "text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]",
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
