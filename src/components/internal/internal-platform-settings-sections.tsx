import { AdminOnly } from "@/components/internal/admin-only";
import { MaintenanceModePanel } from "@/components/internal/maintenance-mode-panel";
import type { MaintenanceModeSettings, MaintenanceScope } from "@/lib/platform/maintenance-types";

export function InternalPlatformSettingsSections({
  data,
  maintenanceScopes,
}: {
  data: { maintenance: MaintenanceModeSettings };
  maintenanceScopes: MaintenanceScope[];
  section?: string;
  siteKey?: "terminal";
}) {
  return (
    <AdminOnly
      siteKey="terminal"
      fallback={<p className="text-[13px] text-muted-foreground">Maintenance controls require Redmont Market Access administrator access.</p>}
    >
      {maintenanceScopes.length > 0 ? (
        <MaintenanceModePanel initial={data.maintenance} visibleScopes={maintenanceScopes} />
      ) : (
        <p className="text-[13px] text-muted-foreground">No maintenance scopes are configured.</p>
      )}
    </AdminOnly>
  );
}
