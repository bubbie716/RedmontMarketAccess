import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { MarketTable } from "@/components/terminal/market-table";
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

type MarketsSearch = {
  q: string;
  asset?: "bonds" | "stocks";
  filter: MarketFilter;
};

function marketButtonLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function validateMarketsSearch(search: Record<string, unknown>): MarketsSearch {
  return {
    q: typeof search.q === "string" ? search.q : "",
    ...(search.asset === "bonds" ? { asset: "bonds" as const } : {}),
    filter:
      search.filter === "gainers" ||
      search.filter === "losers" ||
      search.filter === "trading" ||
      search.filter === "halted" ||
      search.filter === "all"
        ? search.filter
        : "all",
  };
}

export const Route = createFileRoute("/terminal/markets")({
  validateSearch: validateMarketsSearch,
  loaderDeps: ({ search }) => ({ q: search.q, asset: search.asset ?? "stocks" }),
  loader: async ({ deps }) => fetchTerminalMarkets({
    data: {
      query: deps.q || undefined,
      instrumentKind: deps.asset === "bonds" ? "BOND" : "STOCK",
    },
  }),
  head: () => ({ meta: [{ title: "Markets — Redmont Market Access" }] }),
  pendingComponent: () => <RoutePendingFallback label="Loading markets" page="markets" />,
  component: TerminalMarketsPage,
});

function TerminalMarketsPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const { q, filter } = search;
  const asset = search.asset ?? "stocks";
  const navigate = Route.useNavigate();
  const [sortKey, setSortKey] = useState<MarketSortKey>("dayChangePercent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const filterOptions: MarketFilter[] = asset === "bonds"
    ? ["all", "trading", "halted"]
    : ["all", "gainers", "losers", "trading", "halted"];

  const rows = useMemo(() => {
    const filtered = filterSecurities(data.securities, { query: q, filter });
    return sortSecurities(filtered, sortKey, sortDir);
  }, [data.securities, q, filter, sortKey, sortDir]);

  if (data.mode === "unavailable") {
    return <TerminalUnavailableState />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-medium tracking-tight">Markets</h1>
        <p className="mt-1 text-[13px] text-[var(--terminal-muted)]">
          Browse {asset === "bonds" ? "bonds" : "stocks"} available through Redmont Market Access.
        </p>
      </div>

      <AnimatedSegmentedControl
        ariaLabel="Market type"
        className="bg-transparent sm:w-fit"
        optionClassName="px-2.5 text-[12px] font-normal"
        spacing="relaxed"
        indicatorClassName="bg-[var(--terminal-surface-2)]"
        options={(["stocks", "bonds"] as const).map((value) => ({
          value,
          label: marketButtonLabel(value),
          activeTextClassName: "text-[var(--terminal-text)]",
        }))}
        value={asset}
        onValueChange={(value) =>
          void navigate({ search: (prev) => ({ ...prev, asset: value, filter: "all" }), replace: true })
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
          placeholder={asset === "bonds" ? "Search symbol or issuer" : "Search symbol or company"}
          aria-label="Filter markets"
          className="w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3 py-2.5 text-[13px] outline-none focus:border-[var(--terminal-green)] sm:max-w-sm"
        />
        <AnimatedSegmentedControl
          ariaLabel="Market filter"
          className="bg-transparent"
          optionClassName="px-2.5 text-[12px] font-normal"
          spacing="relaxed"
          indicatorClassName="bg-[var(--terminal-surface-2)]"
          options={filterOptions.map((value) => ({
            value,
            label: marketButtonLabel(value),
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

      <MarketTable
        rows={rows}
        sortKey={sortKey}
        sortDir={sortDir}
        onSort={(key) => {
          if (key === sortKey) setSortDir((direction) => (direction === "asc" ? "desc" : "asc"));
          else {
            setSortKey(key);
            setSortDir(key === "symbol" || key === "name" ? "asc" : "desc");
          }
        }}
      />
    </div>
  );
}
