"use client";

import type { FuturesContractSummary } from "@/lib/terminal/types";
import { Link } from "@tanstack/react-router";
import { MoneyValue } from "@/components/terminal/money-value";
import { SecurityStatusBadge } from "@/components/terminal/market-status";

export function FuturesMarketTable({ rows }: { rows: FuturesContractSummary[] }) {
  if (!rows.length) {
    return (
      <p className="rounded-md border border-dashed border-[var(--terminal-border)] px-4 py-8 text-center text-[13px] text-[var(--terminal-muted)]">
        No futures contracts found.
      </p>
    );
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="terminal-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Contract</th>
              <th className="text-right">Size</th>
              <th className="text-right">Tick size</th>
              <th className="text-right">Initial margin</th>
              <th className="text-right">Maintenance margin</th>
              <th className="text-right">Last settlement</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.futuresId}>
                <td className="font-medium text-[var(--terminal-text)]">
                  <Link to="/terminal/security/$symbol" params={{ symbol: row.symbol }} search={{ range: "1D", portfolioId: undefined, instrument: "cfuts" }} className="hover:underline">
                    {row.symbol}
                  </Link>
                </td>
                <td className="max-w-[220px] truncate text-[var(--terminal-muted)]">{row.name}</td>
                <td className="text-right text-[var(--terminal-muted)]">{formatSize(row.contractSize)}</td>
                <td className="text-right text-[var(--terminal-muted)]">{formatSize(row.tickSize)}</td>
                <td className="text-right text-[var(--terminal-muted)]">{formatPercent(row.initialMarginPercent)}</td>
                <td className="text-right text-[var(--terminal-muted)]">{formatPercent(row.maintenanceMarginPercent)}</td>
                <td className="text-right"><MoneyValue value={row.settlementPrice} asPrice size="sm" /></td>
                <td><SecurityStatusBadge status={row.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-0 overflow-hidden md:hidden" aria-label="Futures contracts">
        {rows.map((row) => (
          <li key={row.futuresId} className="border-b border-[var(--terminal-border)] py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to="/terminal/security/$symbol" params={{ symbol: row.symbol }} search={{ range: "1D", portfolioId: undefined, instrument: "cfuts" }} className="font-medium text-[var(--terminal-text)] hover:underline">
                    {row.symbol}
                  </Link>
                  <SecurityStatusBadge status={row.status} />
                </div>
                <p className="mt-0.5 truncate text-[12px] text-[var(--terminal-muted)]">{row.name}</p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--terminal-muted)]">Last settlement</div>
                <MoneyValue value={row.settlementPrice} asPrice size="sm" />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[var(--terminal-muted)]">
              <span>Contract size <strong className="font-medium text-[var(--terminal-text)]">{formatSize(row.contractSize)}</strong></span>
              <span>Tick size <strong className="font-medium text-[var(--terminal-text)]">{formatSize(row.tickSize)}</strong></span>
              <span>Initial margin <strong className="font-medium text-[var(--terminal-text)]">{formatPercent(row.initialMarginPercent)}</strong></span>
              <span>Maintenance <strong className="font-medium text-[var(--terminal-text)]">{formatPercent(row.maintenanceMarginPercent)}</strong></span>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-[var(--terminal-muted)]">
        Last settlement is shown when TSE provides one; it is not a live quote.
      </p>
    </>
  );
}

function formatSize(value: number | null): string {
  return value == null
    ? "—"
    : value.toLocaleString("en-US", { maximumFractionDigits: 8 });
}

function formatPercent(value: number | null): string {
  return value == null ? "—" : `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}
