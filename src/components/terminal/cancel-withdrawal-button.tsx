"use client";

import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, X } from "lucide-react";
import { useState } from "react";
import { cancelTerminalWithdrawalFn } from "@/lib/terminal/cash-management.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function CancelWithdrawalButton({
  requestId,
  amountCents,
}: {
  requestId: string;
  amountCents: number;
}) {
  const router = useRouter();
  const cancelRequest = useServerFn(cancelTerminalWithdrawalFn);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setSubmitting(true);
    setError(null);
    try {
      await cancelRequest({ data: { requestId } });
      setOpen(false);
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this withdrawal. Please try again.");
      void router.invalidate();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        aria-label={`Cancel withdrawal of ${dollars(amountCents)}`}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--terminal-border)] px-3 text-[11px] font-medium text-[var(--terminal-muted)] transition-colors hover:border-[var(--terminal-red)] hover:text-[var(--terminal-red)]"
      >
        <X aria-hidden className="size-3" />
        Cancel
      </button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!submitting) setOpen(nextOpen);
        }}
      >
        <DialogContent className="border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-text)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel withdrawal request?</DialogTitle>
            <DialogDescription className="text-[var(--terminal-muted)]">
              Your {dollars(amountCents)} will be returned to available cash. Requests that have started processing can no longer be cancelled.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-[12px] text-[var(--terminal-red)]">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setOpen(false)}
              className="min-h-10 rounded-full border border-[var(--terminal-border)] px-4 text-[12px] font-medium text-[var(--terminal-text)] disabled:opacity-50"
            >
              Keep request
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void cancel()}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[var(--terminal-red-fill)] px-4 text-[12px] font-medium text-[var(--terminal-red-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <LoaderCircle aria-hidden className="size-3.5 animate-spin" /> : null}
              {submitting ? "Cancelling…" : "Cancel request"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
