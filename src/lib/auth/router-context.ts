import type { RobinhoodUser } from "@/lib/auth/types";
import type { SiteConfig } from "@/config/sites";
import type { MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

export interface RobinhoodRouterContext {
  user: RobinhoodUser | null;
  maintenanceStaff: boolean;
  site: SiteConfig;
  maintenanceScopes: MaintenanceScopeFlags;
}

declare module "@tanstack/react-router" {
  interface Register {
  routerContext: RobinhoodRouterContext;
  }
}
