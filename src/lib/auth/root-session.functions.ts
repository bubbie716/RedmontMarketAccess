import { createServerFn } from "@tanstack/react-start";
import type { RobinhoodUser } from "@/lib/auth/types";
import type { MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

export type RootSession = {
  user: RobinhoodUser | null;
  maintenanceScopes: MaintenanceScopeFlags;
};

/** Single-site Redmont Market Access session read. */
export const fetchRootSession = createServerFn({ method: "GET" }).handler(async (): Promise<RootSession> => {
  const [{ readCurrentUser }, { getMaintenanceScopeFlags }] = await Promise.all([
    import("@/server/auth.service"),
    import("@/server/robinhood-platform-settings.service"),
  ]);
  const [user, maintenanceScopes] = await Promise.all([
    readCurrentUser(),
    getMaintenanceScopeFlags(),
  ]);
  return { user, maintenanceScopes };
});
