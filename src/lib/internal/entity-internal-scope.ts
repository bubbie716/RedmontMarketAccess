import { redirect } from "@tanstack/react-router";
import type { RobinhoodUser } from "@/lib/auth/types";
import { isRobinhoodAdmin } from "@/lib/auth/permissions";

const INTERNAL_PATHS = ["/internal", "/internal/terminal"] as const;

export function isRobinhoodInternalPath(pathname: string): boolean {
  return INTERNAL_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function assertEntityInternalRouteAccess(
  _siteKey: "terminal",
  pathname: string,
  user?: RobinhoodUser | null,
): void {
  if (!isRobinhoodInternalPath(pathname)) throw redirect({ to: "/internal" });
  if (user && !isRobinhoodAdmin(user)) throw redirect({ to: "/terminal" });
}

export function internalHomePathForSite(_siteKey: "terminal"): string {
  return "/internal";
}

export function isInternalPathAllowedForUser(
  _siteKey: "terminal",
  pathname: string,
  user?: RobinhoodUser | null,
): boolean {
  return isRobinhoodInternalPath(pathname) && (!user || isRobinhoodAdmin(user));
}
