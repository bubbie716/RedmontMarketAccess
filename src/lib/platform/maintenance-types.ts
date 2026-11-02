import type { SiteKey } from "@/config/sites";

export const MAINTENANCE_SCOPES = ["sitewide", "terminal"] as const;
export type MaintenanceScope = (typeof MAINTENANCE_SCOPES)[number];

export const PLATFORM_SETTING_KEYS = {
  maintenanceModeEnabled: "maintenanceModeEnabled",
  maintenanceModeTerminalEnabled: "maintenanceModeTerminalEnabled",
  maintenanceModeMessage: "maintenanceModeMessage",
  maintenanceModeStartedAt: "maintenanceModeStartedAt",
  maintenanceModeTerminalStartedAt: "maintenanceModeTerminalStartedAt",
  maintenanceModeUpdatedById: "maintenanceModeUpdatedById",
} as const;

export type MaintenanceScopeFlags = Record<MaintenanceScope, boolean>;

export type MaintenanceModeState = {
  scopes: MaintenanceScopeFlags;
  enabled: boolean;
  activeScopes: MaintenanceScope[];
  message: string;
  scopeStartedAt: Record<MaintenanceScope, string | null>;
  startedAt: string | null;
  updatedAt: string | null;
  updatedById: string | null;
  updatedByUsername: string | null;
};

export type MaintenanceModeSettings = MaintenanceModeState & { canEdit: boolean };

export const DEFAULT_MAINTENANCE_MESSAGE =
  "Redmont Market Access is temporarily offline while scheduled maintenance is performed.";

export const MAINTENANCE_SCOPE_LABELS: Record<MaintenanceScope, string> = {
  sitewide: "Sitewide Maintenance",
  terminal: "Redmont Market Access Maintenance",
};

export const MAINTENANCE_SCOPE_DESCRIPTIONS: Record<MaintenanceScope, string> = {
  sitewide: "All Redmont Market Access pages and services.",
  terminal: "Redmont Market Access customer and operator pages.",
};

export function emptyMaintenanceScopeFlags(): MaintenanceScopeFlags {
  return { sitewide: false, terminal: false };
}

export function emptyMaintenanceScopeStartedAt(): Record<MaintenanceScope, string | null> {
  return { sitewide: null, terminal: null };
}

export function isAnyMaintenanceScopeActive(scopes: MaintenanceScopeFlags): boolean {
  return scopes.sitewide || scopes.terminal;
}

export function getActiveMaintenanceScopes(scopes: MaintenanceScopeFlags): MaintenanceScope[] {
  return MAINTENANCE_SCOPES.filter((scope) => scopes[scope]);
}

export function isMaintenanceActiveForSite(_siteKey: SiteKey, scopes: MaintenanceScopeFlags): boolean {
  return scopes.sitewide || scopes.terminal;
}

export function getMaintenanceScopeForSite(
  _siteKey: SiteKey,
  scopes: MaintenanceScopeFlags,
): MaintenanceScope | null {
  if (scopes.sitewide) return "sitewide";
  return scopes.terminal ? "terminal" : null;
}

export function maintenanceScopesForInternalSettings(_siteKey: SiteKey): MaintenanceScope[] {
  return ["sitewide", "terminal"];
}

export function maintenanceTitleForSite(_siteKey: SiteKey, scope: MaintenanceScope | null): string {
  if (scope === "sitewide") return "Sitewide Maintenance";
  return "Redmont Market Access Maintenance";
}
