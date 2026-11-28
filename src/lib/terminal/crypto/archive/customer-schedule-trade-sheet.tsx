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
import { isTerminalCryptoSymbol } from "@/lib/terminal/crypto/crypto-symbols";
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
} from "@/lib/terminal/scheduled-trade-types";
import { focusDialogCloseButton } from "@/lib/ui/focus-dialog-close";
import { cn } from "@/lib/utils";

type Step = "details" | "review" | "submitting" | "success" | "error";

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

export function ScheduleTradeSheet({
  open,
  onOpenChange,
  portfolioId,
  portfolioName,
  symbol: symbolProp,
  allowSymbolEdit = false,
  defaultQuantity,
  defaultFlorinAmount,
  instrumentKind: instrumentKindProp,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioId: string;
  portfolioName: string;
  symbol: string;
  allowSymbolEdit?: boolean;
  defaultQuantity?: number;
  defaultFlorinAmount?: number;
  instrumentKind?: "STOCK" | "CRYPTO";
  onCreated?: (detail: ScheduledTradeDetail) => void;
}) {
  const navigate = useNavigate();
  const previewFn = useServerFn(previewScheduledTradeFn);
  const createFn = useServerFn(createScheduledTradeFn);
  const [isNarrow, setIsNarrow] = useState(false);

  const [step, setStep] = useState<Step>("details");
  const [symbol, setSymbol] = useState(symbolProp);
  const [quantity, setQuantity] = useState(defaultQuantity ?? 1);
  const [florinAmount, setFlorinAmount] = useState(defaultFlorinAmount ?? 100);
  const [scheduleType, setScheduleType] = useState<"one_time" | "recurring">("one_time");
  const [frequency, setFrequency] = useState<ScheduledTradeFrequency>("weekly");
  const [startLocal, setStartLocal] = useState(defaultStartLocalUtc);
  const [endLocal, setEndLocal] = useState("");
  const [preview, setPreview] = useState<ScheduledTradePreviewResult | null>(null);
  const [result, setResult] = useState<ScheduledTradeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isCrypto =
    instrumentKindProp === "CRYPTO" ||
    isTerminalCryptoSymbol(symbol) ||
    preview?.instrumentKind === "CRYPTO";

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
    setQuantity(defaultQuantity ?? 1);
    setFlorinAmount(defaultFlorinAmount ?? 100);
  }, [open, symbolProp, defaultQuantity, defaultFlorinAmount]);

  const payload = useMemo((): CreateScheduledTradeInput => {
    const crypto = instrumentKindProp === "CRYPTO" || isTerminalCryptoSymbol(symbol);
    return {
      portfolioId,
      symbol,
      side: "buy",
      quantity: crypto ? 0 : quantity,
      florinAmount: crypto ? florinAmount : null,
      instrumentKind: crypto ? "CRYPTO" : "STOCK",
      sizingMode: crypto ? "FLORIN_AMOUNT" : "QUANTITY",
      maxPriceImpactPercent: crypto ? 10 : undefined,
      scheduleType,
      frequency: scheduleType === "recurring" ? frequency : null,
      startAt: utcLocalInputToIso(startLocal),
      endAt: endLocal ? utcLocalInputToIso(endLocal) : null,
    };
  }, [
    portfolioId,
    symbol,
    quantity,
    florinAmount,
    instrumentKindProp,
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

  const sizeLabel = isCrypto ? `$${florinAmount}` : `${quantity} sh`;

  const body = (
    <div className="space-y-4 text-[13px]">
      {step === "details" ? (
        <>
          {allowSymbolEdit ? (
            <label className="block">
              <span className="text-[var(--terminal-muted)]">Symbol</span>
              <input
                className={cn(inputClass, "uppercase")}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                autoCapitalize="characters"
              />
            </label>
          ) : null}
          {isCrypto ? (
            <label className="block">
                <span className="text-[var(--terminal-muted)]">Dollar amount</span>
              <input
                type="number"
                min={0.01}
                step={0.01}
                className={inputClass}
                value={florinAmount}
                onChange={(e) => setFlorinAmount(Number(e.target.value))}
              />
            </label>
          ) : (
            <label className="block">
              <span className="text-[var(--terminal-muted)]">Whole shares</span>
              <input
                type="number"
                min={1}
                step={1}
                className={inputClass}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </label>
          )}
          {isCrypto ? (
            <p className="text-[11px] text-[var(--terminal-muted)]">
              Market orders only. Automated attempts skip when the order would move the market too
              much at execution time.
            </p>
          ) : null}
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

      {step === "review" && preview ? (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-[11px] text-[var(--terminal-muted)]">Order</dt>
              <dd>
                Market · {preview.side.toUpperCase()}{" "}
                {preview.instrumentKind === "CRYPTO" && preview.sizingMode === "FLORIN_AMOUNT"
                  ? `$${preview.florinAmount}`
                  : preview.quantity}{" "}
                {preview.symbol}
                {preview.instrumentKind === "CRYPTO" ? " · Crypto" : ""}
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
                {preview.instrumentKind === "CRYPTO" ? "Total spend (includes fee)" : "Est. value"}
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
                      Redmont fee ({TERMINAL_TRADING_FEE_LABEL})
                    </dt>
                    <dd>
                      <MoneyValue value={preview.estimatedPlatformFee} size="sm" />
                    </dd>
                  </div>
                ) : null}
              </>
            ) : null}
            {preview.instrumentKind === "STOCK" &&
            preview.estimatedValue != null &&
            preview.estimatedFees != null ? (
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
            {preview.instrumentKind === "CRYPTO" ? (
              <li>
                Automated crypto attempts skip when the order would move the market too much at
                execution time. Impact is re-checked on each attempt.
              </li>
            ) : null}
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

      {step === "submitting" ? (
        <TerminalProcessProcessing label="Creating schedule…" />
      ) : null}

      {step === "success" && result ? (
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

      {step === "error" ? (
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
