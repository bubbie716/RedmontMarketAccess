"use client";

import { Link, useNavigate } from "@tanstack/react-router";
import type { Holding } from "@/lib/terminal/types";
import { MoneyValue, PriceChange } from "@/components/terminal/money-value";
import { cn } from "@/lib/utils";

function holdingDisplayValue(holding: Holding): number | null {
  if (holding.instrumentKind === "FUTURES") {
    if (holding.lastPrice == null) return null;
    return Math.abs(holding.quantity) * holding.lastPrice * (holding.contractSize ?? 1);
  }
  return holding.marketValue;
}

export function HoldingsTable({
  holdings,
  portfolioId,
  className,
}: {
  holdings: Holding[];
  portfolioId?: string | null;
  className?: string;
}) {
  const navigate = useNavigate();
  const openSecurity = (holding: Holding) =>
    void navigate({
      to: "/terminal/security/$symbol",
      params: { symbol: holding.symbol },
      search: {
        range: "1D",
        portfolioId: portfolioId ?? undefined,
        instrument: holding.instrumentKind === "FUTURES" ? "cfuts" : holding.instrumentKind === "BOND" ? "bonds" : undefined,
      },
    });

  if (!holdings.length) {
    return (
      <div className="rounded-lg border border-[var(--terminal-border)] px-4 py-10 text-center">
        <p className="text-[15px] font-medium">No holdings yet</p>
        <p className="mt-2 text-[13px] text-[var(--terminal-muted)]">
          Explore markets to find securities and place your first order.
        </p>
        <Link
          to="/terminal/markets"
          search={{ q: "", asset: "all", filter: "all" }}
          className="mt-4 inline-flex rounded-md bg-[var(--terminal-green-fill)] px-4 py-2 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
        >
          Browse markets
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className={cn("hidden md:block overflow-x-auto", className)}>
        <table className="terminal-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Avg cost</th>
              <th className="text-right">Price</th>
              <th className="text-right">Value</th>
              <th className="text-right">Total return</th>
              <th className="text-right">Day</th>
              <th className="text-right">Weight</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr
                key={`${h.instrumentKind ?? "STOCK"}-${h.symbol}`}
                tabIndex={0}
                aria-label={`Open ${h.symbol} security page — ${h.name}`}
                className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--terminal-green)] hover:bg-[var(--terminal-surface-2)]/40"
                onClick={() => openSecurity(h)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  openSecurity(h);
                }}
              >
                <td>
                  <span className="font-medium hover:text-[var(--terminal-green)]">{h.symbol}</span>
                  <div className="mt-0.5 max-w-[160px] truncate text-[11px] text-[var(--terminal-muted)]">
                    {h.name}
                  </div>
                </td>
                <td className="text-right">
                  {h.instrumentKind === "FUTURES"
                    ? `${Math.abs(h.quantity)} ${h.quantity < 0 ? "short" : "long"}`
                    : h.quantity}
                </td>
                <td className="text-right">
                  <MoneyValue value={h.averageCost} asPrice size="sm" />
                </td>
                <td className="text-right">
                  <MoneyValue value={h.lastPrice} asPrice size="sm" />
                </td>
                <td className="text-right">
                  <MoneyValue value={holdingDisplayValue(h)} size="sm" />
                </td>
                <td className="text-right">
                  <PriceChange amount={h.totalReturn} percent={h.totalReturnPercent} compact />
                </td>
                <td className="text-right">
                  <PriceChange amount={h.dayReturn} percent={h.dayReturnPercent} compact />
                </td>
                <td className="text-right text-[var(--terminal-muted)]">
                  {h.weightPercent == null ? "—" : `${h.weightPercent.toFixed(1)}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-0 md:hidden" aria-label="Holdings">
        {holdings.map((h) => (
          <li key={`${h.instrumentKind ?? "STOCK"}-${h.symbol}`} className="border-b border-[var(--terminal-border)] py-3.5">
            <Link
              to="/terminal/security/$symbol"
              params={{ symbol: h.symbol }}
              search={{ range: "1D", portfolioId: portfolioId ?? undefined, instrument: h.instrumentKind === "FUTURES" ? "cfuts" : h.instrumentKind === "BOND" ? "bonds" : undefined }}
              className="block"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{h.symbol}</p>
                  <p className="text-[12px] text-[var(--terminal-muted)]">
                    {h.instrumentKind === "FUTURES" ? `${Math.abs(h.quantity)} ${h.quantity >= 0 ? "long" : "short"} contracts` : `${h.quantity} ${h.instrumentKind === "BOND" ? "units" : "shares"}`}
                    {h.weightPercent == null ? "" : ` · ${h.weightPercent.toFixed(1)}%`}
                  </p>
                </div>
                <div className="text-right">
                  <MoneyValue value={holdingDisplayValue(h)} size="sm" />
                  <div className="mt-0.5">
                    <PriceChange amount={h.totalReturn} percent={h.totalReturnPercent} compact />
                  </div>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AllocationBars({
  holdings,
  rows,
  basisDescription,
}: {
  /** Legacy stock-only path — prefer `rows` for mixed portfolios. */
  holdings?: Holding[];
  rows?: Array<{
    symbol: string;
    weightPercent: number;
    kind?: "STOCK" | "BOND" | "FUTURES" | "CRYPTO";
    name?: string;
  }>;
  basisDescription?: string;
}) {
  const items =
    rows ??
    (holdings ?? [])
      .filter((h) => h.weightPercent != null)
      .map((h) => ({
        symbol: h.symbol,
        weightPercent: h.weightPercent!,
        kind: h.instrumentKind === "FUTURES" ? "FUTURES" as const : h.instrumentKind === "BOND" ? "BOND" as const : "STOCK" as const,
        name: h.name,
      }));
  if (!items.length) return null;
  return (
    <div className="space-y-3" aria-label="Portfolio allocation">
      {basisDescription ? (
        <p className="text-[12px] text-[var(--terminal-muted)]">{basisDescription}</p>
      ) : null}
      {items.map((h) => {
        const kindLabel = h.kind === "CRYPTO" ? "Crypto" : h.kind === "FUTURES" ? "Futures" : h.kind === "BOND" ? "Bond" : h.kind === "STOCK" ? "Stock" : null;
        const aria = kindLabel
          ? `${h.symbol} ${kindLabel} ${h.weightPercent.toFixed(1)} percent`
          : `${h.symbol} ${h.weightPercent.toFixed(1)} percent`;
        return (
          <div key={`${h.kind ?? "row"}-${h.symbol}`} aria-label={aria}>
            <div className="mb-1 flex justify-between gap-2 text-[12px]">
              <span className="min-w-0 truncate">
                {h.symbol}
                {kindLabel ? (
                  <span className="text-[var(--terminal-muted)]"> {kindLabel}</span>
                ) : null}
              </span>
              <span className="shrink-0 tabular-nums text-[var(--terminal-muted)]">
                {h.weightPercent.toFixed(1)}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--terminal-surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--terminal-green)]"
                style={{ width: `${Math.min(100, Math.max(0, h.weightPercent))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
