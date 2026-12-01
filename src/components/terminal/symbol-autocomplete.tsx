"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { SecurityStatusBadge } from "@/components/terminal/market-status";
import { InstrumentKindBadge } from "@/components/terminal/instrument-kind-badge";
import { useSymbolSearch } from "@/hooks/use-symbol-search";
import type { SecuritySummary } from "@/lib/terminal/types";
import { cn } from "@/lib/utils";

/**
 * Reusable keyboard-accessible ticker autocomplete.
 * Selection only via known results — free-typed unknown tickers are rejected.
 */
export function SymbolAutocomplete({
  selected,
  onSelect,
  onClear,
  disabled = false,
  className,
  queryValue,
  onQueryChange,
  allowedInstrumentKinds,
}: {
  selected: Pick<SecuritySummary, "symbol" | "name" | "instrumentKind"> | null;
  onSelect: (row: SecuritySummary) => void;
  onClear: () => void;
  disabled?: boolean;
  className?: string;
  /** Optional controlled search text for forms that start with a prefilled symbol. */
  queryValue?: string;
  onQueryChange?: (value: string) => void;
  /** Restrict results when the caller supports only specific instruments. */
  allowedInstrumentKinds?: readonly NonNullable<SecuritySummary["instrumentKind"]>[];
}) {
  const search = useSymbolSearch();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [unknownError, setUnknownError] = useState<string | null>(null);
  const results = useMemo(() => {
    if (!allowedInstrumentKinds) return search.results;
    const allowed = new Set(allowedInstrumentKinds);
    return search.results.filter((row) => allowed.has(row.instrumentKind ?? "STOCK"));
  }, [allowedInstrumentKinds, search.results]);

  useEffect(() => {
    if (queryValue !== undefined) search.setQuery(queryValue);
  }, [queryValue, search.setQuery]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results]);

  function commit(row: SecuritySummary) {
    setUnknownError(null);
    search.clear();
    setOpen(false);
    onSelect(row);
  }

  function clearSelection() {
    setUnknownError(null);
    search.clear();
    setOpen(false);
    onClear();
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function tryCommitTyped() {
    const q = search.query.trim().toUpperCase();
    if (!q) return;
    const exactMatches = results.filter((r) => r.symbol.toUpperCase() === q);
    if (exactMatches.length === 1) {
      commit(exactMatches[0]!);
      return;
    }
    if (exactMatches.length > 1) {
      setUnknownError("Choose the intended instrument type from the results.");
      setOpen(true);
      return;
    }
    if (results.length === 1) {
      commit(results[0]!);
      return;
    }
    setUnknownError(`Unknown ticker “${search.query.trim()}”`);
    setOpen(true);
  }

  if (selected) {
    return (
      <div className={cn("space-y-1.5", className)}>
        <p className="text-[12px] text-[var(--terminal-muted)]">Security</p>
        <div className="flex min-h-11 items-center gap-2 rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate text-[13px] font-medium text-[var(--terminal-text)]">
              {selected.symbol}
              <InstrumentKindBadge kind={selected.instrumentKind ?? "STOCK"} />
            </p>
            <p className="truncate text-[12px] text-[var(--terminal-muted)]">{selected.name}</p>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={clearSelection}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]"
            aria-label="Change security"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  const showList = open && search.query.trim().length > 0;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label className="block text-[12px] text-[var(--terminal-muted)]" htmlFor={listId + "-input"}>
        Ticker
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--terminal-muted)]"
          aria-hidden
        />
        <input
          id={listId + "-input"}
          ref={inputRef}
          type="text"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={queryValue ?? search.query}
          placeholder="Symbol or company"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && results[activeIndex]
              ? `${listId}-opt-${results[activeIndex]!.instrumentKind ?? "STOCK"}-${results[activeIndex]!.symbol}`
              : undefined
          }
          onChange={(e) => {
            setUnknownError(null);
            search.setQuery(e.target.value);
            onQueryChange?.(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // Allow option mousedown to fire first.
            window.setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              search.clear();
              onQueryChange?.("");
              setOpen(false);
              setUnknownError(null);
              return;
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((i) =>
                results.length === 0 ? 0 : Math.min(i + 1, results.length - 1),
              );
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((i) => Math.max(i - 1, 0));
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              const row = results[activeIndex];
              if (row) {
                commit(row);
              } else {
                tryCommitTyped();
              }
            }
          }}
          className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] py-2.5 pl-10 pr-10 text-[15px] text-[var(--terminal-text)] outline-none placeholder:text-[var(--terminal-muted)] focus:border-[var(--terminal-green)]"
        />
        {(queryValue ?? search.query) ? (
          <button
            type="button"
            className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center text-[var(--terminal-muted)]"
            aria-label="Clear ticker search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              search.clear();
              onQueryChange?.("");
              setUnknownError(null);
            }}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}

        {showList ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Matching securities"
            className="surface-content-enter absolute left-0 right-0 top-[calc(100%+4px)] z-20 max-h-56 overflow-y-auto overscroll-contain rounded-md border border-[var(--terminal-border)] bg-[var(--menu-surface)] shadow-lg"
          >
            {results.length === 0 ? (
              <li className="px-3 py-4 text-center text-[13px] text-[var(--terminal-muted)]">
                No symbols match “{search.query.trim()}”.
              </li>
            ) : (
              results.map((row, index) => (
                <li
                  key={`${row.instrumentKind ?? "STOCK"}-${row.symbol}`}
                  role="option"
                  aria-selected={index === activeIndex}
                >
                  <button
                    type="button"
                    id={`${listId}-opt-${row.instrumentKind ?? "STOCK"}-${row.symbol}`}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left text-[13px]",
                      index === activeIndex
                        ? "bg-[var(--menu-item-selected)]"
                        : "hover:bg-[var(--menu-item-hover)]",
                    )}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => commit(row)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--terminal-text)]">{row.symbol}</span>
                        <InstrumentKindBadge kind={row.instrumentKind ?? "STOCK"} />
                        <SecurityStatusBadge status={row.tradingStatus} />
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-[var(--terminal-muted)]">
                        {row.name}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
      {unknownError ? (
        <p className="text-[12px] text-[var(--terminal-red)]" role="alert">
          {unknownError}
        </p>
      ) : null}
    </div>
  );
}
