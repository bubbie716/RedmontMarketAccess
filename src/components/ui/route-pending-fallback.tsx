import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  SkeletonActivityPage,
  SkeletonGenericPage,
  SkeletonHomePage,
  SkeletonInternalDashboard,
  SkeletonInternalTablePage,
  SkeletonMarketsDashboard,
  SkeletonPortfolioPage,
  SkeletonScheduledTradePage,
  SkeletonSecurityPage,
  SkeletonWatchlistPage,
} from "@/components/ui/skeleton-pages";
import { LOADING_COPY } from "@/lib/ui/route-loading";
import { cn } from "@/lib/utils";

function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/$/, "");
  return trimmed || "/";
}

export type RouteSkeletonPage =
  | "home"
  | "markets"
  | "portfolio"
  | "watchlist"
  | "activity"
  | "scheduled-trade"
  | "security";

function skeletonForPage(page: RouteSkeletonPage): ReactNode {
  switch (page) {
    case "home": return <SkeletonHomePage />;
    case "markets": return <SkeletonMarketsDashboard />;
    case "portfolio": return <SkeletonPortfolioPage />;
    case "watchlist": return <SkeletonWatchlistPage />;
    case "activity": return <SkeletonActivityPage />;
    case "scheduled-trade": return <SkeletonScheduledTradePage />;
    case "security": return <SkeletonSecurityPage />;
  }
}

/**
 * Pick a structural skeleton that mirrors the destination route.
 * Parent layouts (nav/hero) stay mounted; this fills the outlet only.
 */
export function resolveRouteSkeleton(pathname: string): ReactNode {
  const path = normalizePath(pathname);

  if (path.startsWith("/internal")) {
    if (path === "/internal") {
      return <SkeletonInternalDashboard />;
    }
    if (path.includes("/settings")) {
      return <SkeletonInternalTablePage />;
    }
    return <SkeletonInternalTablePage />;
  }

  if (path.startsWith("/terminal")) {
    if (path.startsWith("/terminal/orders/scheduled/")) {
      return <SkeletonScheduledTradePage />;
    }
    if (path === "/terminal/orders") return <SkeletonActivityPage />;
    if (path.startsWith("/terminal/portfolio")) return <SkeletonPortfolioPage />;
    if (path === "/terminal/watchlist") return <SkeletonWatchlistPage />;
    if (path.startsWith("/terminal/security/")) return <SkeletonSecurityPage />;
    return <SkeletonMarketsDashboard />;
  }

  if (path === "/") return <SkeletonMarketsDashboard />;

  return <SkeletonGenericPage />;
}

/**
 * Global TanStack Router pending UI — structural skeletons instead of a spinner.
 * Site chrome from parent layouts remains visible.
 */
export function RoutePendingFallback({
  label = LOADING_COPY.route,
  page,
  className,
}: {
  label?: string;
  page?: RouteSkeletonPage;
  className?: string;
}) {
  const pathname = useRouterState({
    select: (s) => s.location.pathname,
  });

  return (
    <div className={cn("min-h-0 flex-1 py-2", className)} data-pending-label={label}>
      {page ? skeletonForPage(page) : resolveRouteSkeleton(pathname)}
    </div>
  );
}
