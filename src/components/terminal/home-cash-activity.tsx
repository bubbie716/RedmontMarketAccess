import type {
  HomeCashActivityRecord,
  HomePendingWithdrawalRequest,
  OrderRecord,
} from "@/lib/terminal/types";
import { Link } from "@tanstack/react-router";
import { MoneyValue } from "@/components/terminal/money-value";
import { OrderStatusBadge } from "@/components/terminal/orders-list";
import { formatActivityDateTime } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";
import { CancelWithdrawalButton } from "@/components/terminal/cancel-withdrawal-button";

type RecentEntry =
  | { id: string; occurredAt: string; type: "order"; order: OrderRecord }
  | { id: string; occurredAt: string; type: "cash"; activity: HomeCashActivityRecord };

function withdrawalStatusLabel(status: HomeCashActivityRecord["status"]): string {
  if (status === "PAID") return "Paid";
  if (status === "CANCELLED") return "Cancelled";
  if (status === "REJECTED") return "Declined";
  return "Pending";
}

export function HomeRecentActivityList({
  orders,
  cashActivity,
}: {
  orders: OrderRecord[];
  cashActivity: HomeCashActivityRecord[];
}) {
  const entries: RecentEntry[] = [
    ...orders.map((order) => ({
      id: `order:${order.id}`,
      occurredAt: order.submittedAt,
      type: "order" as const,
      order,
    })),
    ...cashActivity.map((activity) => ({
      id: `cash:${activity.id}`,
      occurredAt: activity.occurredAt,
      type: "cash" as const,
      activity,
    })),
  ]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .slice(0, 3);

  if (entries.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[var(--terminal-border)] px-4 py-6 text-[13px] text-[var(--terminal-muted)]">
        No recent deposits, withdrawals, transfers, or orders.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[var(--terminal-border)] rounded-lg border border-[var(--terminal-border)] px-4">
      {entries.map((entry) =>
        entry.type === "order" ? (
          <li key={entry.id} className="flex flex-wrap items-center gap-3 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{entry.order.symbol}</span>
                <span
                  className={cn(
                    "text-[11px] uppercase tracking-[0.12em]",
                    entry.order.side === "buy"
                      ? "text-[var(--terminal-green)]"
                      : "text-[var(--terminal-red)]",
                  )}
                >
                  {entry.order.instrumentKind === "FUTURES" ? entry.order.side === "buy" ? "long" : "short" : entry.order.side}
                </span>
                <OrderStatusBadge status={entry.order.status} />
              </div>
              <p className="mt-1 text-[12px] text-[var(--terminal-muted)]">
                {entry.order.quantity} {entry.order.instrumentKind === "FUTURES" ? "contracts" : entry.order.instrumentKind === "BOND" ? "units" : "shares"} · {entry.order.type} · {formatActivityDateTime(entry.order.submittedAt)}
              </p>
            </div>
            <MoneyValue value={entry.order.estimatedValue} size="sm" />
          </li>
        ) : (
          <CashActivityRow key={entry.id} activity={entry.activity} />
        ),
      )}
    </ul>
  );
}

function CashActivityRow({ activity }: { activity: HomeCashActivityRecord }) {
  const isDeposit = activity.kind === "deposit";
  const isTransfer = activity.kind === "transfer";
  const isRejected = activity.status === "REJECTED" || activity.status === "CANCELLED";
  const amount = activity.amountCents / 100;
  const displayAmount = isTransfer
    ? amount
    : isDeposit || isRejected
      ? amount
      : -amount;
  const label =
    isDeposit
      ? "Deposit"
      : isTransfer
        ? "Transfer"
        : activity.status === "PAID"
          ? "Withdrawal"
          : "Withdrawal request";
  const transferTarget = activity.description?.replace(/^Cash transfer to /, "");

  return (
    <li className="flex flex-wrap items-center gap-3 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-[var(--menu-item-selected)] px-1.5 py-0.5 text-[11px] font-medium">
            {label}
          </span>
          {!isDeposit && !isTransfer ? (
            <span className="text-[11px] text-[var(--terminal-muted)]">
              {withdrawalStatusLabel(activity.status)}
            </span>
          ) : null}
        </div>
        <p className="mt-1 truncate text-[12px] text-[var(--terminal-muted)]">
          {isTransfer && activity.description
            ? `${activity.portfolioName} → ${transferTarget} · ${formatActivityDateTime(activity.occurredAt)}`
            : `${activity.portfolioName} · ${formatActivityDateTime(activity.occurredAt)}`}
        </p>
      </div>
      <MoneyValue
        value={displayAmount}
        signed={!isRejected && !isTransfer}
        size="sm"
        className={cn(
          "shrink-0",
          isTransfer
            ? "text-[var(--terminal-muted)]"
            : isDeposit
            ? "text-[var(--terminal-green)]"
            : isRejected
              ? "text-[var(--terminal-muted)]"
              : "text-[var(--terminal-red)]",
        )}
      />
    </li>
  );
}

export function PendingWithdrawalsSection({
  requests,
}: {
  requests: HomePendingWithdrawalRequest[];
}) {
  return (
    <section className="mt-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[14px] font-medium">Pending withdrawals</h3>
        {requests.length > 0 ? (
          <span className="text-[11px] text-[var(--terminal-muted)]">
            {requests.length} pending
          </span>
        ) : null}
      </div>
      {requests.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--terminal-border)] px-4 py-5 text-[12px] text-[var(--terminal-muted)]">
          No pending withdrawal requests.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--terminal-border)] rounded-lg border border-[var(--terminal-border)] px-4">
          {requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <Link
                  to="/terminal/portfolio/$portfolioId"
                  params={{ portfolioId: request.portfolioId }}
                  search={{ range: "1D" }}
                  className="truncate text-[13px] font-medium hover:text-[var(--terminal-green)]"
                >
                  {request.portfolioName}
                </Link>
                <p className="mt-0.5 text-[11px] text-[var(--terminal-muted)]">
                  Requested {formatActivityDateTime(request.createdAt)} · {request.canCancel ? "Pending staff review" : "Processing"}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
                <MoneyValue
                  value={-(request.amountCents / 100)}
                  signed
                  size="sm"
                  className="shrink-0 text-[var(--terminal-red)]"
                />
                {request.canCancel ? (
                  <CancelWithdrawalButton requestId={request.id} amountCents={request.amountCents} />
                ) : (
                  <span className="text-[11px] text-[var(--terminal-muted)]">Processing</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
