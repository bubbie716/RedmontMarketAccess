"use client";

/**
 * Redmont Market Access order process UI — shared motion language for customer actions
 * (Details → Review → Processing → Success | Pending | Error).
 */
import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, Check, Clock3, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export type TerminalProcessOutcomeKind = "success" | "pending" | "error";
export type TerminalProcessSummaryRow = {
  label: string;
  value: ReactNode;
  secondary?: ReactNode;
  mono?: boolean;
  copyValue?: string;
};

export const TERMINAL_PROCESS_MOTION = { successMs: 420, minimumMs: 650 } as const;

export async function waitTerminalProcessMin(startedAt: number, minimumMs = TERMINAL_PROCESS_MOTION.minimumMs) {
  const remaining = minimumMs - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => window.setTimeout(resolve, remaining));
}

function SummaryCopyControl({
  fullValue,
  label,
}: {
  fullValue: string;
  label: string;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    if (!copied && !copyError) return;
    const timer = window.setTimeout(() => {
      setCopied(false);
      setCopyError(false);
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [copied, copyError]);

  async function copyFull() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullValue);
      } else {
        const area = document.createElement("textarea");
        area.value = fullValue;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        if (!ok) throw new Error("copy_failed");
      }
      setCopyError(false);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void copyFull()}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-[var(--terminal-border)] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green)]"
        aria-label={copied ? "Copied" : label}
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : copyError ? "Could not copy. Long-press the reference to select it." : ""}
      </span>
      {copied ? (
        <span className="text-[11px] font-normal text-[var(--terminal-muted)]" aria-hidden>
          Copied
        </span>
      ) : null}
      {copyError ? (
        <span className="text-[11px] font-normal text-[var(--terminal-red)]" role="status">
          Copy failed
        </span>
      ) : null}
    </span>
  );
}

export function TerminalProcessSummary({
  rows,
  className,
}: {
  rows: TerminalProcessSummaryRow[];
  className?: string;
}) {
  return (
    <dl className={cn("space-y-3 text-[14px]", className)}>
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
        >
          <dt className="shrink-0 text-[12px] text-[var(--terminal-muted)] sm:text-[14px]">
            {row.label}
          </dt>
          <dd
            className={cn(
              "min-w-0 font-medium text-[var(--terminal-text)] sm:text-right",
              row.mono && "font-mono text-[12px] font-normal",
            )}
          >
            <span className="flex min-w-0 items-center gap-2 sm:justify-end">
              <span
                className={cn(
                  "min-w-0 tabular-nums",
                  row.copyValue
                    ? "break-all"
                    : "break-words [overflow-wrap:anywhere] sm:break-normal",
                  !row.copyValue && "whitespace-normal",
                )}
              >
                {row.value}
              </span>
              {row.copyValue ? (
                <SummaryCopyControl
                  fullValue={row.copyValue}
                  label="Copy full order reference"
                />
              ) : null}
            </span>
            {row.secondary ? (
              <span className="mt-0.5 block text-[12px] font-normal text-[var(--terminal-muted)]">
                {row.secondary}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ProcessingGraphic() {
  return (
    <svg viewBox="0 0 40 40" className="size-10 text-[var(--terminal-text)]" aria-hidden>
      <circle
        cx="20"
        cy="20"
        r="16"
        className="stroke-[var(--terminal-surface-2)]"
        strokeWidth="3"
        fill="none"
      />
      <circle
        cx="20"
        cy="20"
        r="16"
        className="origin-center stroke-current motion-safe:animate-[spin_1.1s_linear_infinite] motion-reduce:animate-none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="70 100"
        fill="none"
      />
    </svg>
  );
}

export function TerminalProcessGraphic({
  kind,
}: {
  kind: TerminalProcessOutcomeKind | "processing";
}) {
  if (kind === "processing") {
    return <ProcessingGraphic />;
  }

  if (kind === "success") {
    return (
      <div
        className="flex size-12 items-center justify-center rounded-full bg-[var(--terminal-text)] text-[var(--terminal-bg)]"
        aria-hidden
        style={{ animationDuration: `${TERMINAL_PROCESS_MOTION.successMs}ms` }}
      >
        <Check className="size-6 motion-safe:animate-in motion-safe:zoom-in-50 motion-reduce:animate-none" />
      </div>
    );
  }

  if (kind === "pending") {
    return (
      <div
        className="flex size-12 items-center justify-center rounded-full border border-[var(--terminal-border)] bg-[var(--terminal-surface-2)] text-[var(--terminal-text)]"
        aria-hidden
      >
        <Clock3 className="size-6" />
      </div>
    );
  }

  return (
    <div
      className="flex size-12 items-center justify-center rounded-full border border-[var(--terminal-red)]/40 bg-[var(--terminal-red)]/10 text-[var(--terminal-red)]"
      aria-hidden
    >
      <AlertCircle className="size-6" />
    </div>
  );
}

export function TerminalProcessState({
  kind,
  title,
  children,
  liveMessage,
  className,
}: {
  kind: TerminalProcessOutcomeKind | "processing";
  title: string;
  children?: ReactNode;
  liveMessage?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-4 py-6 text-center",
        kind === "processing" && "py-10",
        className,
      )}
      role="status"
      aria-live="polite"
      aria-busy={kind === "processing" ? true : undefined}
    >
      <TerminalProcessGraphic kind={kind} />
      <div className="space-y-2">
        <p className="text-[15px] font-semibold text-[var(--terminal-text)]">{title}</p>
        {children ? (
          <div className="space-y-1.5 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
            {children}
          </div>
        ) : null}
      </div>
      <span className="sr-only">{liveMessage ?? title}</span>
    </div>
  );
}

export function TerminalProcessResult({
  kind,
  title,
  children,
  summary,
  details,
  onDone,
  onSecondary,
  secondaryLabel,
  primaryLabel = "Done",
  onPrimary,
  liveMessage,
}: {
  kind: TerminalProcessOutcomeKind;
  title: string;
  children?: ReactNode;
  summary?: TerminalProcessSummaryRow[];
  /** Optional collapsed / secondary content below the summary (e.g. full reference). */
  details?: ReactNode;
  onDone: () => void;
  onSecondary?: () => void;
  secondaryLabel?: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  liveMessage?: string;
}) {
  return (
    <div className="space-y-5">
      <TerminalProcessState kind={kind} title={title} liveMessage={liveMessage}>
        {children}
      </TerminalProcessState>
      {summary && summary.length > 0 ? (
        <div className="rounded-xl border border-[var(--terminal-border)] px-4 py-3 text-left">
          <TerminalProcessSummary rows={summary} />
        </div>
      ) : null}
      {details ? <div className="text-left">{details}</div> : null}
      <div className="flex flex-col gap-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onPrimary ?? onDone}
          className="min-h-11 w-full rounded-md bg-[var(--terminal-green-fill)] px-4 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
        >
          {primaryLabel}
        </button>
        {onSecondary ? (
          <button
            type="button"
            onClick={onSecondary}
            className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] px-4 text-[13px] text-[var(--terminal-text)]"
          >
            {secondaryLabel ?? "New order"}
          </button>
        ) : null}
        {onPrimary ? (
          <button
            type="button"
            onClick={onDone}
            className="min-h-11 w-full rounded-md text-[13px] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)]"
          >
            Done
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function TerminalProcessError({
  title = "Something went wrong",
  message,
  onEdit,
  onRetry,
  onClose,
  editLabel = "Edit order",
  retryLabel = "Back to review",
  closeLabel = "Close",
}: {
  title?: string;
  message: string;
  onEdit?: () => void;
  onRetry?: () => void;
  onClose?: () => void;
  editLabel?: string;
  retryLabel?: string;
  closeLabel?: string;
}) {
  return (
    <div className="space-y-5">
      <TerminalProcessState kind="error" title={title} liveMessage={`${title}. ${message}`}>
        <p role="alert">{message}</p>
      </TerminalProcessState>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-md border border-[var(--terminal-border)] px-4 text-[13px] text-[var(--terminal-text)]"
          >
            {closeLabel}
          </button>
        ) : null}
        {onEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="min-h-11 rounded-md border border-[var(--terminal-border)] px-4 text-[13px] text-[var(--terminal-text)]"
          >
            {editLabel}
          </button>
        ) : null}
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-md bg-[var(--terminal-green-fill)] px-4 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
          >
            {retryLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Dedicated processing view for Redmont Market Access financial actions. */
export function TerminalProcessProcessing({ label = "Submitting order…" }: { label?: string }) {
  return <TerminalProcessState kind="processing" title={label} liveMessage={label} />;
}
