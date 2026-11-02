import { createServerFn } from "@tanstack/react-start";
import type { MaintenanceScope } from "@/lib/platform/maintenance-types";

export const fetchMaintenanceMode = createServerFn({ method: "GET" }).handler(async () => {
  const { getMaintenanceMode } = await import("@/server/robinhood-platform-settings.service");
  return getMaintenanceMode();
});

export const fetchMaintenanceModeSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { getMaintenanceModeSettings } = await import("@/server/robinhood-platform-settings.service");
  return getMaintenanceModeSettings();
});

export const setMaintenanceModeOps = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { scope: MaintenanceScope; enabled: boolean; message?: string; reason: string }) => input,
  )
  .handler(async ({ data }) => {
    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Maintenance mode update");
    const { requireAuth } = await import("@/server/auth.service");
    const { setMaintenanceScope } = await import("@/server/robinhood-platform-settings.service");
    const user = await requireAuth();
    return setMaintenanceScope(user.id, data);
  });
