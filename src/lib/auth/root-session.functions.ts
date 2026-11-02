import { createServerFn } from "@tanstack/react-start";
import type { RobinhoodUser } from "@/lib/auth/types";
import type { MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";
import { emptyMaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

export type RootSession = {
  user: RobinhoodUser | null;
  maintenanceScopes: MaintenanceScopeFlags;
};

/** Single-site Redmont Market Access session read. */
export const fetchRootSession = createServerFn({ method: "GET" }).handler(async (): Promise<RootSession> => {
  const { readCurrentUser } = await import("@/server/auth.service");
  const user = await readCurrentUser();
  return { user, maintenanceScopes: emptyMaintenanceScopeFlags() };
});
