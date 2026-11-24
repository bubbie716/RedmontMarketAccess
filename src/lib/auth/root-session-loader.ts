import { createIsomorphicFn } from "@tanstack/react-start";
import type { RobinhoodUser } from "@/lib/auth/types";
import { fetchRootSession } from "@/lib/auth/root-session.functions";
import { fetchRootSessionCached } from "@/lib/auth/root-session-cache";
import type { MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";
import type { TermsAcceptanceStatus } from "@/lib/legal/terms-acceptance.types";
import { TERMS_DOCUMENT_VERSION } from "@/lib/legal/terms-document";

export type RootSessionLoadResult = {
  user: RobinhoodUser | null;
  maintenanceStaff: boolean;
  maintenanceScopes: MaintenanceScopeFlags;
  termsAcceptance: TermsAcceptanceStatus;
};

/** SSR reads the session directly; client uses cached server fn to avoid import-protection issues. */
export const loadRootSession = createIsomorphicFn()
  .server(async (): Promise<RootSessionLoadResult> => {
    const [
      { readCurrentUser },
      { getMaintenanceScopeFlags },
      { getTermsAcceptanceStatus },
      { isMaintenanceStaffDiscordId },
    ] = await Promise.all([
      import("@/server/auth.service"),
      import("@/server/robinhood-platform-settings.service"),
      import("@/server/terms-acceptance.service"),
      import("@/server/maintenance-staff.service"),
    ]);
    const [user, maintenanceScopes] = await Promise.all([
      readCurrentUser(),
      getMaintenanceScopeFlags(),
    ]);
    const termsAcceptance = user
      ? await getTermsAcceptanceStatus(user.id)
      : { required: false, version: TERMS_DOCUMENT_VERSION, updatedTerms: false };
    const maintenanceStaff = isMaintenanceStaffDiscordId(user?.discordId);
    return { user, maintenanceStaff, maintenanceScopes, termsAcceptance };
  })
  .client(async (): Promise<RootSessionLoadResult> => {
    return fetchRootSessionCached(fetchRootSession);
  });
