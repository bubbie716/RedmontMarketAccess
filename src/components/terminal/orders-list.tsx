"use client";

import type { OrderRecord, OrderStatus } from "@/lib/terminal/types";
import { MoneyValue } from "@/components/terminal/money-value";
import { formatActivityDateTime } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const styles: Record<OrderStatus, string> = {
    open: "text-[var(--terminal-green)] border-[var(--terminal-green)]/30",
    filled: "text-[var(--terminal-text)] border-[var(--terminal-border)]",
    cancelled: "text-[var(--terminal-muted)] border-[var(--terminal-border)]",
    rejected: "text-[var(--terminal-red)] border-[var(--terminal-red)]/30",
    partial: "text-[var(--terminal-text)] border-[var(--terminal-border)]",
  };
  return (
    <span
      className={cn(
        "inline-flex rounded-md border px-2 py-0.5 text-[10px] uppercase tracking-[0.12em]",
        styles[status],
      )}
    >
      {status}
    </span>
  );
}

function orderSubtitle(order: OrderRecord): string {
  const unit = order.instrumentKind === "FUTURES" ? "contracts" : order.instrumentKind === "BOND" ? "units" : "shares";
  return `${order.quantity} ${unit} · ${order.type}`;
}

export function OrdersList({
  orders,
  onSelect,
  onCancel,
}: {
  orders: OrderRecord[];
  onSelect?: (order: OrderRecord) => void;
  onCancel?: (orderId: string) => void;
}) {
  const stockOrders = orders.filter(
    (order) => order.instrumentKind !== "CRYPTO" && order.executionVenue !== "ROBINHOOD_CRYPTO",
  );
  if (!stockOrders.length) {
    return (
      <div className="rounded-lg border border-[var(--terminal-border)] px-4 py-10 text-center">
        <p className="text-[15px] font-medium">No orders yet</p>
        <p className="mt-2 text-[13px] text-[var(--terminal-muted)]">
          Buy and sell orders you place will appear here.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[var(--terminal-border)]" aria-label="Orders">
      {stockOrders.map((order) => (
          <li key={order.id} className="flex flex-wrap items-center gap-3 py-3.5">
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => onSelect?.(order)}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{order.symbol}</span>
                {order.instrumentKind === "BOND" ? (
                  <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--terminal-muted)]">Bond</span>
                ) : null}
                {order.instrumentKind === "FUTURES" ? (
                  <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--terminal-muted)]">Futures</span>
                ) : null}
                <span
                  className={cn(
                    "text-[11px] uppercase tracking-[0.12em]",
                    order.side === "buy"
                      ? "text-[var(--terminal-green)]"
                      : "text-[var(--terminal-red)]",
                  )}
                >
                  {order.instrumentKind === "FUTURES" ? order.side === "buy" ? "long" : "short" : order.side}
                </span>
                <OrderStatusBadge status={order.status} />
              </div>
              <p className="mt-1 text-[12px] text-[var(--terminal-muted)]">
                {orderSubtitle(order)}
                {order.limitPrice != null ? ` @ ` : ""}
                {order.limitPrice != null ? (
                  <MoneyValue value={order.limitPrice} asPrice size="sm" />
                ) : null}
                {" · "}
                {formatActivityDateTime(order.submittedAt)}
              </p>
            </button>
            <div className="text-right">
              <MoneyValue value={order.estimatedValue} size="sm" />
              {order.status === "open" && onCancel ? (
                <button
                  type="button"
                  className="mt-1 block text-[12px] text-[var(--terminal-muted)] hover:text-[var(--terminal-red)]"
                  onClick={() => onCancel(order.id)}
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </li>
      ))}
    </ul>
  );
}
