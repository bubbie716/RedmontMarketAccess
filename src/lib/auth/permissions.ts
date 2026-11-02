import type { RobinhoodUser } from "@/lib/auth/types";
import { hasTag } from "@/lib/auth/tags";

export function isRobinhoodAdmin(user: RobinhoodUser): boolean {
  return hasTag(user, "robinhood_admin");
}

export function canAccessInternal(user: RobinhoodUser): boolean {
  return isRobinhoodAdmin(user);
}

export function canAccessAnyInternal(user: RobinhoodUser): boolean {
  return isRobinhoodAdmin(user);
}

export function canAccessInternalForSite(user: RobinhoodUser, siteKey: "terminal"): boolean {
  return siteKey === "terminal" && isRobinhoodAdmin(user);
}

export function canBypassMaintenanceMode(user: RobinhoodUser | null | undefined): boolean {
  return Boolean(user && isRobinhoodAdmin(user));
}
