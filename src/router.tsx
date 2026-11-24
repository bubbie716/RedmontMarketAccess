import { createRouter } from "@tanstack/react-router";
import { RoutePendingFallback } from "@/components/ui/loading-indicator";
import { ROUTE_PENDING_MIN_MS, ROUTE_PENDING_MS } from "@/lib/ui/route-loading";
import { routeTree } from "./routeTree.gen";
import { getDefaultSiteConfig } from "@/config/sites";
import type { RobinhoodRouterContext } from "@/lib/auth/router-context";
import { emptyMaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

export const getRouter = () => {
  const router = createRouter({
    routeTree,
    context: {
      user: null,
      maintenanceStaff: false,
      site: getDefaultSiteConfig(),
      maintenanceScopes: emptyMaintenanceScopeFlags(),
      } satisfies RobinhoodRouterContext,
    notFoundMode: "root",
    scrollRestoration: false,
    defaultPreloadStaleTime: 30_000,
    defaultStaleTime: 30_000,
    defaultGcTime: 5 * 60_000,
    defaultPendingMs: ROUTE_PENDING_MS,
    defaultPendingMinMs: ROUTE_PENDING_MIN_MS,
    defaultPendingComponent: RoutePendingFallback,
  });

  return router;
};
