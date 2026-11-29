import { MoneyValue } from "@/components/terminal/money-value";
import { formatActivityDateTime } from "@/lib/format-datetime";
import type { TerminalCashFlowRecord } from "@/lib/terminal/types";
import { cn } from "@/lib/utils";
import { CancelWithdrawalButton } from "@/components/terminal/cancel-withdrawal-button";

function withdrawalStatusLabel(status: TerminalCashFlowRecord["status"]): string {
  if (status === "PAID") return "Paid";
  if (status === "CANCELLED") return "Cancelled";
  if (status === "REJECTED") return "Declined";
  return "Pending";
}

export function CashFlowList({ records }: { records: TerminalCashFlowRecord[] }) {
  if (records.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--terminal-border)] px-4 py-10 text-center">
        <p className="text-[15px] font-medium">No cash flow yet</p>
        <p className="mt-2 text-[13px] text-[var(--terminal-muted)]">
          Deposits, withdrawals, and portfolio transfers will appear here.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[var(--terminal-border)]" aria-label="Cash flow">
      {records.map((record) => {
        const isDeposit = record.kind === "deposit";
        const isTransfer = record.kind === "transfer";
        const transferIn = record.transferDirection === "in";
        const isRejected = record.status === "REJECTED" || record.status === "CANCELLED";
        const label = isDeposit
          ? "Deposit"
          : isTransfer
            ? transferIn
              ? "Transfer in"
              : "Transfer out"
            : record.status === "PAID"
              ? "Withdrawal"
              : "Withdrawal request";
        const isPositive = isDeposit || isRejected || (isTransfer && transferIn);

        return (
          <li key={`${record.kind}:${record.id}`} className="flex flex-wrap items-center gap-3 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{label}</span>
                <span className="text-[11px] text-[var(--terminal-muted)]">
                  {isDeposit ? "Posted" : isTransfer ? "Completed" : withdrawalStatusLabel(record.status)}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-[var(--terminal-muted)]">
                {isTransfer && record.description ? `${record.description} · ` : ""}
                {formatActivityDateTime(record.occurredAt)}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
              <MoneyValue
                value={isPositive ? record.amountCents / 100 : -record.amountCents / 100}
                signed={!isRejected}
                size="sm"
                className={cn(
                  "shrink-0",
                  isDeposit || (isTransfer && transferIn)
                    ? "text-[var(--terminal-green)]"
                    : isRejected
                      ? "text-[var(--terminal-muted)]"
                      : "text-[var(--terminal-red)]",
                )}
              />
              {record.kind === "withdrawal_request" && record.status === "PENDING" ? (
                record.canCancel ? (
                  <CancelWithdrawalButton requestId={record.id} amountCents={record.amountCents} />
                ) : (
                  <span className="text-[11px] text-[var(--terminal-muted)]">Processing</span>
                )
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
