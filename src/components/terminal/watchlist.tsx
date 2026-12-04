"use client";

import { Link } from "@tanstack/react-router";
import type { WatchlistItem } from "@/lib/terminal/types";
import { MoneyValue, PriceChange } from "@/components/terminal/money-value";
import { Sparkline } from "@/components/terminal/sparkline";
import { SecurityStatusBadge } from "@/components/terminal/market-status";

export function WatchlistPanel({
  items,
  onRemove,
  busyItemKey,
}: {
  items: WatchlistItem[];
  onRemove?: (item: WatchlistItem) => void;
  busyItemKey?: string | null;
}) {
  const visibleItems = items.filter((item) => item.instrumentKind !== "CRYPTO");
  if (!visibleItems.length) {
    return (
      <div className="rounded-lg border border-[var(--terminal-border)] px-4 py-10 text-center">
        <p className="text-[15px] font-medium">Your watchlist is empty</p>
        <p className="mt-2 text-[13px] text-[var(--terminal-muted)]">
          Add securities to track prices here.
        </p>
        <Link
          to="/terminal/markets"
          search={{ q: "", asset: "all", filter: "all" }}
          className="mt-4 inline-flex rounded-md bg-[var(--terminal-green-fill)] px-4 py-2 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
        >
          Discover markets
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[var(--terminal-border)]" aria-label="Watchlist">
      {visibleItems.map((item) => (
        <li
          key={`${item.instrumentKind ?? "STOCK"}:${item.symbol}`}
          className="flex items-center gap-3 py-3.5"
        >
          <Link
            to="/terminal/security/$symbol"
            params={{ symbol: item.symbol }}
            search={{
              range: "1D",
              portfolioId: undefined,
              instrument:
                item.instrumentKind === "BOND"
                  ? "bonds"
                  : item.instrumentKind === "FUTURES"
                    ? "cfuts"
                    : undefined,
            }}
            className="min-w-0 flex-1"
          >
            <div className="flex items-center gap-2">
              <span className="font-medium">{item.symbol}</span>
              {item.instrumentKind === "BOND" || item.instrumentKind === "FUTURES" ? (
                <span className="rounded border border-[var(--terminal-border)] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[var(--terminal-muted)]">
                  {item.instrumentKind === "BOND" ? "Bond" : "Future"}
                </span>
              ) : null}
              <SecurityStatusBadge status={item.tradingStatus} />
            </div>
            <p className="mt-0.5 truncate text-[12px] text-[var(--terminal-muted)]">
              {item.name}
            </p>
          </Link>
          {item.quoteAvailable && item.sparkline.length > 0 ? (
            <Sparkline
              data={item.sparkline}
              positive={(item.dayChange ?? 0) >= 0}
              width={56}
              height={24}
            />
          ) : (
            <span className="w-14 text-center text-[12px] text-[var(--terminal-muted)]">—</span>
          )}
          <div className="min-w-[88px] text-right">
            <MoneyValue value={item.lastPrice} asPrice size="sm" />
            <div className="mt-0.5">
              <PriceChange
                amount={item.dayChange}
                percent={item.dayChangePercent}
                compact
              />
            </div>
          </div>
          {onRemove ? (
            <button
              type="button"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-[12px] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]"
              onClick={() => onRemove(item)}
              disabled={busyItemKey === `${item.instrumentKind ?? "STOCK"}:${item.symbol}`}
              aria-label={`Remove ${item.symbol} from watchlist`}
            >
              Remove
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
