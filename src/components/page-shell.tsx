import type { ReactNode } from "react";

/** Compact shared surface for Redmont Market Access operator panels. */
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        "min-w-0 max-w-full rounded-xl border border-border bg-surface-1/80 p-5 sm:p-6 transition-colors duration-200 hover:border-border-strong " +
        className
      }
    >
      {children}
    </div>
  );
}
