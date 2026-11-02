import { createIsomorphicFn } from "@tanstack/react-start";
import type { RobinhoodUser } from "@/lib/auth/types";
import { fetchRootSession } from "@/lib/auth/root-session.functions";
import { fetchRootSessionCached } from "@/lib/auth/root-session-cache";
import type { MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";
import { emptyMaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

export type RootSessionLoadResult = {
  user: RobinhoodUser | null;
  maintenanceScopes: MaintenanceScopeFlags;
};

/** SSR reads the session directly; client uses cached server fn to avoid import-protection issues. */
export const loadRootSession = createIsomorphicFn()
  .server(async (): Promise<RootSessionLoadResult> => {
    const { readCurrentUser } = await import("@/server/auth.service");
    const user = await readCurrentUser();
    return { user, maintenanceScopes: emptyMaintenanceScopeFlags() };
  })
  .client(async (): Promise<RootSessionLoadResult> => {
    return fetchRootSessionCached(fetchRootSession);
  });
