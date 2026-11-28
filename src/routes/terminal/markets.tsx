import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { MarketTable } from "@/components/terminal/market-table";
import { FuturesMarketTable } from "@/components/terminal/futures-market-table";
import { AnimatedSegmentedControl } from "@/components/terminal/animated-segmented-control";
import { TerminalUnavailableState } from "@/components/terminal/terminal-app-shell";
import { fetchTerminalMarkets } from "@/lib/terminal/terminal.functions";
import {
  filterSecurities,
  sortSecurities,
  type MarketFilter,
  type MarketSortKey,
} from "@/lib/terminal/market-filters";
import { RoutePendingFallback } from "@/components/ui/route-pending-fallback";

type MarketAsset = "all" | "bonds" | "stocks" | "cfuts";
type MarketsSearch = {
  q: string;
  asset: MarketAsset;
  filter: MarketFilter;
};

function marketButtonLabel(value: string): string {
  if (value === "cfuts") return "CFUTs";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function validateMarketsSearch(search: Record<string, unknown>): MarketsSearch {
  const asset: MarketAsset = search.asset === "stocks" || search.asset === "bonds" || search.asset === "cfuts"
    ? search.asset
    : "all";
  const requestedFilter = search.filter === "gainers" ||
    search.filter === "losers" ||
    search.filter === "trading" ||
    search.filter === "halted" ||
    search.filter === "all"
    ? search.filter
    : "all";
  return {
    q: typeof search.q === "string" ? search.q : "",
    asset,
    filter: asset !== "stocks" && (requestedFilter === "gainers" || requestedFilter === "losers")
      ? "all"
      : requestedFilter,
  };
}

export const Route = createFileRoute("/terminal/markets")({
  validateSearch: validateMarketsSearch,
  loaderDeps: ({ search }) => ({ q: search.q, asset: search.asset }),
  loader: async ({ deps }) => fetchTerminalMarkets({
    data: {
      query: deps.q || undefined,
      asset: deps.asset,
    },
  }),
  head: () => ({ meta: [{ title: "Markets — Redmont Market Access" }] }),
  pendingComponent: () => <RoutePendingFallback label="Loading markets" page="markets" />,
  component: TerminalMarketsPage,
});

function TerminalMarketsPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const { q, filter, asset } = search;
  const navigate = Route.useNavigate();
  const [sortKey, setSortKey] = useState<MarketSortKey>("dayChangePercent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filterOptions: MarketFilter[] = asset === "stocks"
    ? ["all", "gainers", "losers", "trading", "halted"]
    : ["all", "trading", "halted"];
  const stocks = useMemo(() => sortSecurities(
    filterSecurities(data.stocks, { query: q, filter }), sortKey, sortDir,
  ), [data.stocks, q, filter, sortKey, sortDir]);
  const bonds = useMemo(() => sortSecurities(
    filterSecurities(data.bonds, { query: q, filter }), sortKey, sortDir,
  ), [data.bonds, q, filter, sortKey, sortDir]);
  const cfuts = useMemo(() => data.cfuts.filter((contract) => {
    const normalizedQuery = q.trim().toLowerCase();
    if (normalizedQuery && !`${contract.symbol} ${contract.name}`.toLowerCase().includes(normalizedQuery)) return false;
    if (filter === "trading" && contract.status !== "trading") return false;
    if (filter === "halted" && contract.status !== "halted") return false;
    // TSE's current futures catalog has no daily-change value to rank.
    if (filter === "gainers" || filter === "losers") return false;
    return true;
  }), [data.cfuts, q, filter]);

  if (data.mode === "unavailable") {
    return <TerminalUnavailableState />;
  }

  function handleSort(key: MarketSortKey) {
    if (key === sortKey) setSortDir((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "symbol" || key === "name" ? "asc" : "desc");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-medium tracking-tight">Markets</h1>
        <p className="mt-1 text-[13px] text-[var(--terminal-muted)]">
          {asset === "all"
            ? "Browse stocks, bonds, and CFUT contracts listed by TSE."
            : asset === "bonds"
              ? "Browse bonds available through Redmont Market Access."
              : asset === "cfuts"
                ? "Browse CFUT contracts listed by TSE."
                : "Browse stocks available through Redmont Market Access."}
        </p>
      </div>

      <AnimatedSegmentedControl
        ariaLabel="Market type"
        className="bg-transparent sm:w-fit"
        optionClassName="px-2.5 text-[12px] font-normal"
        spacing="relaxed"
        indicatorClassName="bg-[var(--terminal-surface-2)]"
        options={(["all", "stocks", "bonds", "cfuts"] as const).map((value) => ({
          value,
          label: marketButtonLabel(value),
          activeTextClassName: "text-[var(--terminal-text)]",
        }))}
        value={asset}
        onValueChange={(value) =>
          void navigate({
            search: (prev) => ({ ...prev, asset: value as MarketAsset, filter: "all" }),
            replace: true,
          })
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          value={q}
          onChange={(event) =>
            void navigate({
              search: (prev) => ({ ...prev, q: event.target.value }),
              replace: true,
            })
          }
          placeholder={asset === "bonds" ? "Search symbol or issuer" : asset === "cfuts" ? "Search contract or symbol" : asset === "all" ? "Search all markets" : "Search symbol or company"}
          aria-label="Filter markets"
          className="w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3 py-2.5 text-[13px] outline-none focus:border-[var(--terminal-green)] sm:max-w-sm"
        />
        <AnimatedSegmentedControl
          ariaLabel="Trading status"
          className="bg-transparent"
          optionClassName="px-2.5 text-[12px] font-normal"
          spacing="relaxed"
          indicatorClassName="bg-[var(--terminal-surface-2)]"
          options={filterOptions.map((value) => ({
            value,
            label: value === "all" ? "Any status" : marketButtonLabel(value),
            activeTextClassName: "text-[var(--terminal-text)]",
          }))}
          value={filter}
          onValueChange={(value) =>
            void navigate({
              search: (prev) => ({ ...prev, filter: value }),
              replace: true,
            })
          }
        />
      </div>

      {asset === "stocks" ? (
        <MarketTable rows={stocks} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
      ) : asset === "bonds" ? (
        <MarketTable rows={bonds} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
      ) : asset === "cfuts" ? (
        <FuturesMarketTable rows={cfuts} />
      ) : (
        <div className="space-y-8">
          <MarketSection title="Stocks" empty={!stocks.length}>
            <MarketTable rows={stocks} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
          </MarketSection>
          <MarketSection title="Bonds" empty={!bonds.length}>
            <MarketTable rows={bonds} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
          </MarketSection>
          <MarketSection title="CFUTs" empty={!cfuts.length}>
            <FuturesMarketTable rows={cfuts} />
          </MarketSection>
        </div>
      )}
    </div>
  );
}

function MarketSection({
  title,
  empty,
  children,
}: {
  title: string;
  empty: boolean;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-[15px] font-medium text-[var(--terminal-text)]">{title}</h2>
      {empty ? (
        <p className="rounded-md border border-dashed border-[var(--terminal-border)] px-4 py-6 text-[13px] text-[var(--terminal-muted)]">
          No {title.toLowerCase()} found.
        </p>
      ) : children}
    </section>
  );
}
