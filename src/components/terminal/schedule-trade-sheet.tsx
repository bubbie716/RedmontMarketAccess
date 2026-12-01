"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AnimatedSegmentedControl } from "@/components/terminal/animated-segmented-control";
import { MoneyValue } from "@/components/terminal/money-value";
import { SymbolAutocomplete } from "@/components/terminal/symbol-autocomplete";
import { TERMINAL_TRADING_FEE_LABEL } from "@/lib/terminal/trading-fees";
import {
  TERMINAL_PROCESS_MOTION,
  TerminalProcessError,
  TerminalProcessProcessing,
  TerminalProcessResult,
  waitTerminalProcessMin,
  type TerminalProcessSummaryRow,
} from "@/components/terminal/terminal-process-ui";
import { isUiLabMode } from "@/lib/auth/ui-lab";
import { TERMINAL_SCHEDULED_TRADE_UTC_HELP } from "@/lib/terminal/scheduled-trade-schedule";
import {
  createScheduledTradeFn,
  previewScheduledTradeFn,
} from "@/lib/terminal/scheduled-trade.functions";
import type {
  CreateScheduledTradeInput,
  ScheduledTradeDetail,
  ScheduledTradeFrequency,
  ScheduledTradePreviewResult,
  ScheduledTradeInstrumentKind,
} from "@/lib/terminal/scheduled-trade-types";
import type { SecuritySummary } from "@/lib/terminal/types";
import { focusDialogCloseButton } from "@/lib/ui/focus-dialog-close";
import { cn } from "@/lib/utils";

type Step = "details" | "review" | "submitting" | "success" | "error";
const SCHEDULED_TRADE_ALLOWED_INSTRUMENTS = ["STOCK", "BOND", "FUTURES"] as const;

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-sm min-h-11";

/** Parse datetime-local as an explicit UTC instant (V1 schedule policy). */
function utcLocalInputToIso(value: string): string {
  if (!value) return "";
  const normalized = value.length === 16 ? `${value}:00` : value;
  return `${normalized}.000Z`;
}

function defaultStartLocalUtc(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function dateInputMaxForInstrument(raw: string | null | undefined): string | undefined {
  const date = raw?.slice(0, 10);
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T23:59` : undefined;
}

export function ScheduleTradeSheet({
  open,
  onOpenChange,
  portfolioId,
  portfolioName,
  symbol: symbolProp,
  instrumentKind = "STOCK",
  instrumentDateLimit = null,
  allowSymbolEdit = false,
  defaultQuantity,
  onCreated,
  disabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioId: string;
  portfolioName: string;
  symbol: string;
  instrumentKind?: ScheduledTradeInstrumentKind;
  instrumentDateLimit?: string | null;
  allowSymbolEdit?: boolean;
  defaultQuantity?: number;
  onCreated?: (detail: ScheduledTradeDetail) => void;
  disabled?: boolean;
}) {
  const navigate = useNavigate();
  const previewFn = useServerFn(previewScheduledTradeFn);
  const createFn = useServerFn(createScheduledTradeFn);
  const [isNarrow, setIsNarrow] = useState(false);

  const [step, setStep] = useState<Step>("details");
  const [symbol, setSymbol] = useState(symbolProp);
  const [selectedSecurity, setSelectedSecurity] = useState<SecuritySummary | null>(null);
  const [quantity, setQuantity] = useState(defaultQuantity ?? 1);
  const [scheduleType, setScheduleType] = useState<"one_time" | "recurring">("one_time");
  const [frequency, setFrequency] = useState<ScheduledTradeFrequency>("weekly");
  const [startLocal, setStartLocal] = useState(defaultStartLocalUtc);
  const [endLocal, setEndLocal] = useState("");
  const [preview, setPreview] = useState<ScheduledTradePreviewResult | null>(null);
  const [result, setResult] = useState<ScheduledTradeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setSymbol(symbolProp);
    setSelectedSecurity(null);
    setQuantity(defaultQuantity ?? 1);
  }, [open, symbolProp, defaultQuantity]);

  const effectiveInstrumentKind: ScheduledTradeInstrumentKind =
    selectedSecurity?.instrumentKind === "BOND" || selectedSecurity?.instrumentKind === "FUTURES"
      ? selectedSecurity.instrumentKind
      : instrumentKind;
  const instrumentDateLimitValue = effectiveInstrumentKind === "BOND"
    ? selectedSecurity?.bond?.maturityDate ?? instrumentDateLimit
    : effectiveInstrumentKind === "FUTURES"
      ? selectedSecurity?.futures?.expirationDate ?? instrumentDateLimit
      : null;
  const instrumentDateInputMax = dateInputMaxForInstrument(instrumentDateLimitValue);

  const payload = useMemo((): CreateScheduledTradeInput => {
    return {
      portfolioId,
      symbol,
      instrumentKind: selectedSecurity?.instrumentKind === "BOND" || selectedSecurity?.instrumentKind === "FUTURES"
        ? selectedSecurity.instrumentKind
        : instrumentKind,
      side: "buy",
      quantity,
      florinAmount: null,
      scheduleType,
      frequency: scheduleType === "recurring" ? frequency : null,
      startAt: utcLocalInputToIso(startLocal),
      endAt: endLocal ? utcLocalInputToIso(endLocal) : null,
    };
  }, [
    portfolioId,
    symbol,
    instrumentKind,
    selectedSecurity,
    quantity,
    scheduleType,
    frequency,
    startLocal,
    endLocal,
  ]);

  const reset = useCallback(() => {
    setStep("details");
    setPreview(null);
    setResult(null);
    setError(null);
  }, []);

  const handleClose = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  async function runPreview() {
    if (disabled) return;
    if (allowSymbolEdit && !selectedSecurity) {
      setError("Choose a stock, bond, or futures instrument from the symbol suggestions first.");
      return;
    }
    setError(null);
    try {
      const nextPreview = await previewFn({ data: payload });
      setPreview(nextPreview);
      if (!nextPreview.ok) {
        setError(nextPreview.errors[0] ?? "Unable to preview schedule.");
        return;
      }
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^BAD_REQUEST:/, "") : "Preview failed.");
      setStep("error");
    }
  }

  async function runSubmit() {
    if (disabled) return;
    setError(null);
    let startedAt = Date.now();
    try {
      setStep("submitting");
      startedAt = Date.now();
      const created = await createFn({
        data: {
          ...payload,
          uiLabScenario: isUiLabMode() ? "success" : undefined,
        },
      });
      await waitTerminalProcessMin(startedAt, TERMINAL_PROCESS_MOTION.minimumMs);
      setResult(created);
      setStep("success");
      onCreated?.(created);
    } catch (err) {
      await waitTerminalProcessMin(startedAt, TERMINAL_PROCESS_MOTION.minimumMs);
      setError(err instanceof Error ? err.message.replace(/^BAD_REQUEST:/, "") : "Submit failed.");
      setStep("error");
    }
  }

  const sizeLabel = `${quantity} ${effectiveInstrumentKind === "FUTURES" ? "contracts" : effectiveInstrumentKind === "BOND" ? "bond units" : "shares"}`;

  const body = (
    <div className="space-y-4 text-[13px]">
      {disabled ? (
        <div role="status" className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 leading-relaxed text-[var(--terminal-muted)]">
          <p className="font-medium text-[var(--terminal-text)]">Scheduled orders are disabled</p>
          <p className="mt-1">You can still place immediate paper orders using live TSE prices.</p>
        </div>
      ) : null}
      {!disabled && step === "details" ? (
        <>
          {allowSymbolEdit ? (
            <SymbolAutocomplete
              selected={selectedSecurity}
              queryValue={selectedSecurity ? undefined : symbol}
              onQueryChange={(value) => {
                setSymbol(value.toUpperCase());
                setSelectedSecurity(null);
                setError(null);
              }}
              onSelect={(row) => {
                setSelectedSecurity(row);
                setSymbol(row.symbol);
                setError(null);
              }}
              onClear={() => {
                setSelectedSecurity(null);
                setSymbol("");
              }}
              allowedInstrumentKinds={SCHEDULED_TRADE_ALLOWED_INSTRUMENTS}
            />
          ) : null}
          <label className="block">
            <span className="text-[var(--terminal-muted)]">
              Whole {effectiveInstrumentKind === "FUTURES" ? "contracts" : effectiveInstrumentKind === "BOND" ? "bond units" : "shares"}
            </span>
            <input
              type="number"
              min={1}
              step={1}
              className={inputClass}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          <AnimatedSegmentedControl
            ariaLabel="Schedule type"
            className="rounded-md bg-[var(--terminal-bg)]"
            indicatorClassName="bg-[var(--terminal-surface-2)]"
            options={[
              { value: "one_time", label: "One time", activeTextClassName: "text-[var(--terminal-text)]" },
              { value: "recurring", label: "Recurring", activeTextClassName: "text-[var(--terminal-text)]" },
            ]}
            value={scheduleType}
            onValueChange={setScheduleType}
          />
          <div
            className="trade-mode-reveal"
            data-open={scheduleType === "recurring"}
            aria-hidden={scheduleType !== "recurring"}
          >
            <div>
              <label className="block">
                <span className="text-[var(--terminal-muted)]">Frequency</span>
                <select
                  className={inputClass}
                  value={frequency}
                  disabled={scheduleType !== "recurring"}
                  tabIndex={scheduleType === "recurring" ? 0 : -1}
                  onChange={(e) => setFrequency(e.target.value as ScheduledTradeFrequency)}
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every two weeks</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
            </div>
          </div>
          <label className="block">
            <span className="text-[var(--terminal-muted)]">Start date and time (UTC)</span>
            <input
              type="datetime-local"
              className={inputClass}
              value={startLocal}
              max={instrumentDateInputMax}
              onChange={(e) => setStartLocal(e.target.value)}
            />
          </label>
          <div
            className="trade-mode-reveal"
            data-open={scheduleType === "recurring"}
            aria-hidden={scheduleType !== "recurring"}
          >
            <div>
              <label className="block">
                <span className="text-[var(--terminal-muted)]">End date (optional, UTC)</span>
                <input
                  type="datetime-local"
                  className={inputClass}
                  value={endLocal}
                  max={instrumentDateInputMax}
                  disabled={scheduleType !== "recurring"}
                  tabIndex={scheduleType === "recurring" ? 0 : -1}
                  onChange={(e) => setEndLocal(e.target.value)}
                />
              </label>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--terminal-muted)]">
            {TERMINAL_SCHEDULED_TRADE_UTC_HELP}
          </p>
          {instrumentDateLimitValue ? (
            <p className="text-[11px] leading-relaxed text-[var(--terminal-muted)]">
              This {effectiveInstrumentKind === "BOND" ? "bond" : "futures contract"} cannot be scheduled after its {effectiveInstrumentKind === "BOND" ? "maturity" : "expiration"} date ({instrumentDateLimitValue.slice(0, 10)}). Recurring schedules end by that date.
            </p>
          ) : null}
          {error ? <p className="text-[var(--terminal-red)]">{error}</p> : null}
          <button
            type="button"
            className="min-h-11 w-full rounded-md bg-[var(--terminal-green-fill)] px-4 py-2 text-sm font-medium text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-90 motion-reduce:transition-none"
            onClick={() => void runPreview()}
          >
            Review schedule
          </button>
        </>
      ) : null}

      {!disabled && step === "review" && preview ? (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">Order</dt>
              <dd>
                Market · {preview.side.toUpperCase()} {preview.quantity} {effectiveInstrumentKind === "FUTURES" ? "contracts" : effectiveInstrumentKind === "BOND" ? "bond units" : "shares"} {preview.symbol}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">Portfolio</dt>
              <dd>{portfolioName}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">Schedule</dt>
              <dd>
                {preview.scheduleType === "one_time"
                  ? "One time"
                  : `Recurring · ${preview.frequency ?? ""}`}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">
                Est. price/unit
              </dt>
              <dd>
                <MoneyValue
                  value={preview.estimatedValue != null && preview.quantity > 0
                    ? preview.estimatedValue / preview.quantity
                    : null}
                  asPrice
                  size="sm"
                />
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">
                Est. value
              </dt>
              <dd>
                {preview.estimatedValue != null ? (
                  <MoneyValue value={preview.estimatedValue} size="sm" />
                ) : (
                  "—"
                )}
              </dd>
            </div>
            {preview.estimatedFees != null ? (
              <>
                {preview.estimatedPlatformFee != null ? (
                  <div>
                    <dt className="text-[11px] text-[var(--terminal-muted)]">
                      RMA fee ({TERMINAL_TRADING_FEE_LABEL})
                    </dt>
                    <dd>
                      <MoneyValue value={preview.estimatedPlatformFee} size="sm" />
                    </dd>
                  </div>
                ) : null}
              </>
            ) : null}
            {preview.estimatedValue != null && preview.estimatedFees != null ? (
              <div>
                <dt className="text-[11px] text-[var(--terminal-muted)]">
                  Estimated total with fee
                </dt>
                <dd>
                  <MoneyValue
                    value={preview.estimatedValue + preview.estimatedFees}
                    size="sm"
                  />
                </dd>
              </div>
            ) : null}
            <div className="col-span-2">
              <dt className="text-[11px] text-[var(--terminal-muted)]">First attempt (UTC)</dt>
              <dd>{new Date(preview.startAt).toUTCString()}</dd>
            </div>
          </dl>
          <ul className="space-y-1.5 rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-3 text-[11px] leading-relaxed text-[var(--terminal-muted)]">
            <li>Estimated value uses the current indicative price and is not reserved or guaranteed.</li>
            <li>
              Price, buying power, holdings, permissions, and market availability are checked
              again at each attempt.
            </li>
            <li>An attempt may be skipped, delayed, rejected, or failed.</li>
            <li>Cancelling does not reverse an order already submitted or executed.</li>
            <li>{TERMINAL_SCHEDULED_TRADE_UTC_HELP}</li>
          </ul>
          {preview.warnings.map((w) => (
            <p key={w} className="text-[12px] text-[var(--terminal-muted)]">
              {w}
            </p>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              className="flex-1 rounded-md border border-[var(--terminal-border)] px-3 py-2 min-h-11"
              onClick={() => setStep("details")}
            >
              Back
            </button>
            <button
              type="button"
              className="min-h-11 flex-1 rounded-md bg-[var(--terminal-green-fill)] px-3 py-2 text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-90 motion-reduce:transition-none"
              onClick={() => void runSubmit()}
            >
              Confirm schedule
            </button>
          </div>
        </>
      ) : null}

      {!disabled && step === "submitting" ? (
        <TerminalProcessProcessing label="Creating schedule…" />
      ) : null}

      {!disabled && step === "success" && result ? (
        <TerminalProcessResult
          kind="success"
          title={`Scheduled ${result.side} ${sizeLabel} ${result.symbol}`}
          summary={scheduleSuccessSummary(result, portfolioName, sizeLabel)}
          onDone={() => handleClose(false)}
          primaryLabel="View scheduled trade"
          onPrimary={() => {
            handleClose(false);
            void navigate({
              to: "/terminal/orders",
              search: {
                tab: "scheduled",
                instructionId: result.id,
                portfolioId,
                status: "all",
                side: "all",
              },
            });
          }}
          liveMessage={`Scheduled buy created for ${result.symbol}.`}
        />
      ) : null}

      {!disabled && step === "error" ? (
        <TerminalProcessError
          title="Could not create schedule"
          message={error ?? "Something went wrong."}
          onEdit={() => setStep("details")}
          editLabel="Try again"
        />
      ) : null}
    </div>
  );

  if (isNarrow) {
    return (
      <Sheet open={open} onOpenChange={handleClose}>
        <SheetContent
          side="bottom"
          className={cn(
            "gap-0 rounded-t-xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-0 text-[var(--terminal-text)]",
            "max-h-[min(90dvh,calc(100dvh-1rem))] overflow-hidden",
          )}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusDialogCloseButton(event.currentTarget);
          }}
        >
          <SheetHeader className="border-b border-[var(--terminal-border)] px-4 py-3 pr-14 text-left">
          <SheetTitle>Schedule buy</SheetTitle>
            <SheetDescription className="text-[var(--terminal-muted)]">
              BUY {symbol} · {portfolioName} · Market only
            </SheetDescription>
          </SheetHeader>
          <div className="overflow-y-auto overscroll-contain p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {body}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-text)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Schedule buy</DialogTitle>
          <DialogDescription className="text-[var(--terminal-muted)]">
            BUY {symbol} · {portfolioName} · Market orders only
          </DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}

function scheduleSuccessSummary(
  result: ScheduledTradeDetail,
  portfolioName: string,
  sizeLabel: string,
): TerminalProcessSummaryRow[] {
  return [
    { label: "Portfolio", value: portfolioName },
    { label: "Side", value: result.side.toUpperCase() },
    { label: "Symbol", value: result.symbol },
    { label: "Size", value: sizeLabel },
    { label: "Schedule", value: result.id, mono: true },
  ];
}
