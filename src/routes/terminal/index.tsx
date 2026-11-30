import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { MoneyValue, PriceChange } from "@/components/terminal/money-value";
import { WatchlistPanel } from "@/components/terminal/watchlist";
import {
  HomeRecentActivityList,
  PendingWithdrawalsSection,
} from "@/components/terminal/home-cash-activity";
import { MarketTable } from "@/components/terminal/market-table";
import {
  CreatePortfolioDialog,
  CreatePortfolioCard,
  HomePortfolioCard,
} from "@/components/terminal/portfolio-switcher";
import { QuickTradeDialog } from "@/components/terminal/quick-trade-dialog";
import { CashManagementActions } from "@/components/terminal/cash-management-dialogs";
import { fetchTerminalHome } from "@/lib/terminal/terminal.functions";
import { RoutePendingFallback } from "@/components/ui/route-pending-fallback";

export const Route = createFileRoute("/terminal/")({
  loader: async () => {
    return fetchTerminalHome();
  },
  head: () => ({
    meta: [{ title: "Home — Redmont Market Access" }],
  }),
  pendingComponent: () => <RoutePendingFallback label="Loading Terminal home" page="home" />,
  component: TerminalHomePage,
});

function TerminalHomePage() {
  const {
    dashboard,
    userDisplayName,
    recentCashActivity,
    pendingWithdrawalRequests,
    paperTradingEnabled,
  } = Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [quickTradeOpen, setQuickTradeOpen] = useState(false);
  const tradeButtonRef = useRef<HTMLButtonElement>(null);

  const {
    marketDataAvailable,
    combinedValue,
    combinedDayChange,
    combinedDayChangePercent,
    portfolios,
    watchlistPreview,
    movers,
    recentOrders,
  } = dashboard;

  const greetingName = userDisplayName?.trim() || "there";
  const hasPendingLiveFuturesOrder = !paperTradingEnabled && recentOrders.some((order) =>
    order.instrumentKind === "FUTURES" && (order.status === "open" || order.status === "partial"),
  );

  useEffect(() => {
    if (!hasPendingLiveFuturesOrder) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void router.invalidate();
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [hasPendingLiveFuturesOrder, router]);

  return (
    <div className="min-w-0 space-y-10 overflow-x-clip">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
            Home
          </p>
          <h1 className="mt-1 text-[26px] font-medium tracking-tight sm:text-[30px]">
            Good day, {greetingName}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-[12px] text-[var(--terminal-muted)]">
              Combined across {portfolios.length} portfolio
              {portfolios.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            {marketDataAvailable ? "Total value" : "Portfolio value"}
          </p>
          {combinedValue == null ? (
            <p className="mt-1 text-[18px] font-medium text-[var(--terminal-muted)]">
              Cash balances unavailable
            </p>
          ) : (
            <>
              <MoneyValue value={combinedValue} size="lg" className="mt-1" animateOnChange />
              {marketDataAvailable || combinedDayChange != null ? (
                <div className="mt-1 flex justify-end">
                  <PriceChange amount={combinedDayChange} percent={combinedDayChangePercent} />
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <button
          ref={tradeButtonRef}
          type="button"
          onClick={() => setQuickTradeOpen(true)}
          className="min-h-11 rounded-md bg-[var(--terminal-green-fill)] px-3.5 py-2 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
        >
          Trade
        </button>
        {portfolios[0] ? (
          <CashManagementActions portfolios={portfolios} paperTradingEnabled={paperTradingEnabled} />
        ) : null}
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-medium">Portfolios</h2>
        </div>
        <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {portfolios.map((p) => (
            <HomePortfolioCard key={p.id} portfolio={p} />
          ))}
          <CreatePortfolioCard onClick={() => setCreateOpen(true)} />
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <SectionHeader title="Watchlist" href="/terminal/watchlist" />
          {watchlistPreview.length === 0 ? (
            <EmptyHint message="Your watchlist is empty. Add stocks from Watchlist or Markets." />
          ) : (
            <WatchlistPanel items={watchlistPreview} />
          )}
        </section>
        <section>
          <SectionHeader title="Recent activity" href="/terminal/orders" />
          <HomeRecentActivityList orders={recentOrders} cashActivity={recentCashActivity} />
          <PendingWithdrawalsSection requests={pendingWithdrawalRequests} />
        </section>
      </div>

      {marketDataAvailable && (movers.gainers.length > 0 || movers.losers.length > 0) ? (
        <section>
          <SectionHeader title="Market movers" href="/terminal/markets" />
          <div className="grid gap-8 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-[12px] text-[var(--terminal-muted)]">Gainers</p>
              <MarketTable rows={movers.gainers} />
            </div>
            <div>
              <p className="mb-2 text-[12px] text-[var(--terminal-muted)]">Losers</p>
              <MarketTable rows={movers.losers} />
            </div>
          </div>
        </section>
      ) : null}

      <CreatePortfolioDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(p) => {
          void navigate({
            to: "/terminal/portfolio/$portfolioId",
            params: { portfolioId: p.id },
            search: { range: "1D" },
          });
        }}
      />

      <QuickTradeDialog
        open={quickTradeOpen}
        onOpenChange={setQuickTradeOpen}
        initialPortfolios={portfolios}
        onCloseAutoFocus={() => {
          tradeButtonRef.current?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}

function EmptyHint({ message }: { message: string }) {
  return (
    <p className="rounded-lg border border-dashed border-[var(--terminal-border)] px-4 py-6 text-[13px] text-[var(--terminal-muted)]">
      {message}
    </p>
  );
}

function SectionHeader({ title, href }: { title: string; href?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[15px] font-medium">{title}</h2>
      {href ? (
        <Link
          to={href}
          className="text-[12px] text-[var(--terminal-muted)] hover:text-[var(--terminal-green)]"
        >
          View all
        </Link>
      ) : null}
    </div>
  );
}
