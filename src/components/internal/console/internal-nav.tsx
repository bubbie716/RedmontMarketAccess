"use client";

import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

const ROBINHOOD_INTERNAL_LINKS = [
  { label: "Home", to: "/internal/terminal/system", match: "/internal/terminal/system" },
  { label: "Inbox", to: "/internal/terminal/inbox", match: "/internal/terminal/inbox" },
  { label: "Investors", to: "/internal/terminal/investors", match: "/internal/terminal/investors" },
  { label: "Portfolios", to: "/internal/terminal/portfolios", match: "/internal/terminal/portfolios" },
  { label: "Orders", to: "/internal/terminal/orders", match: "/internal/terminal/orders" },
] as const;

export function InternalNavLinks({ onNavigate, idPrefix = "robinhood-internal-nav" }: {
  onNavigate?: () => void;
  idPrefix?: string;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <nav aria-label="Redmont Market Access operations" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
      <ul className="space-y-px">
        {ROBINHOOD_INTERNAL_LINKS.map((link) => {
          const active = pathname === link.match || pathname.startsWith(`${link.match}/`);
          return (
            <li key={`${idPrefix}-${link.to}`}>
              <Link
                to={link.to}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative block rounded-sm px-2 py-2 pl-3 text-[13px] leading-snug transition-colors",
                  active
                    ? "bg-surface-2 font-medium text-foreground before:absolute before:inset-y-1 before:left-0 before:w-[2px] before:rounded-full before:bg-[var(--terminal-green)]"
                    : "text-muted-foreground hover:bg-surface-2/60 hover:text-foreground",
                )}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
