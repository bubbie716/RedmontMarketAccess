/**
 * UI LAB ONLY — DO NOT ENABLE IN PRODUCTION
 *
 * Enabled by setting `VITE_UI_LAB_MODE=true`. When active, auth guards
 * are bypassed and a fixed mock user is injected so Lovable's UI Lab
 * can preview authenticated/protected pages without Discord OAuth,
 * database sessions, or real login flows.
 *
 * This file MUST be a no-op when the flag is unset. Never import or
 * use the mock user from production code paths.
 */
import type { RobinhoodUser } from "@/lib/auth/types";

export function isUiLabMode(): boolean {
  // Vite inlines import.meta.env on client/SSR builds; Node unit tests fall back to process.env.
  try {
    const fromImportMeta = import.meta.env?.VITE_UI_LAB_MODE;
    const flag =
      typeof fromImportMeta === "string" ? fromImportMeta : process.env.VITE_UI_LAB_MODE;
    const enabled = flag === "true";
    const isProd =
      import.meta.env?.PROD === true || process.env.NODE_ENV === "production";
    if (enabled && isProd) {
      console.error(
        "[ui-lab] VITE_UI_LAB_MODE is set in a production build — auth bypass disabled.",
      );
      return false;
    }
    return enabled;
  } catch {
    return process.env.VITE_UI_LAB_MODE === "true" && process.env.NODE_ENV !== "production";
  }
}

/** UI LAB ONLY — DO NOT ENABLE IN PRODUCTION */
export const UI_LAB_MOCK_USER: RobinhoodUser = {
  id: "ui-lab-user",
  discordId: "000000000000000000",
  discordUsername: "carter",
  avatarUrl: null,
  email: "carter.townshend@ui-lab.local",
  minecraftUsername: "carter",
  tags: [],
  accountStatus: "active",
  internalAccess: false,
  createdAt: new Date("2025-01-01T00:00:00.000Z").toISOString(),
  lastLoginAt: new Date("2025-01-01T00:00:00.000Z").toISOString(),
};

/** UI LAB ONLY — returns the mock user when the flag is on, else null. */
export function getUiLabUserIfEnabled(): RobinhoodUser | null {
  if (!isUiLabMode()) return null;
  return UI_LAB_MOCK_USER;
}
