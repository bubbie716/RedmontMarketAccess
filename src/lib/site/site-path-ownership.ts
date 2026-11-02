import type { SiteKey } from "@/config/sites";

const ROBINHOOD_PATH_PREFIXES = ["/terminal", "/internal/terminal"] as const;

function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/$/, "");
  return trimmed || "/";
}

/** The standalone app has one product, so only Redmont Market Access paths have an owner. */
export function siteKeyForOwnedPath(pathname: string): SiteKey | null {
  const path = normalizePathname(pathname);
  return ROBINHOOD_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  ) ? "terminal" : null;
}

/** Entity paths for the sole Redmont Market Access product. */
export function siteKeyForEntityPath(pathname: string): SiteKey | null {
  return siteKeyForOwnedPath(pathname);
}
