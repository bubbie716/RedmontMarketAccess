/**
 * Preserve the Redmont Market Access site context when composing localhost internal search updates.
 */
import { DEV_SITE_SEARCH_KEY } from "@/lib/site/local-dev-site";
import { normalizeInternalSearch } from "@/lib/internal/normalize-internal-search";

export function readDevSiteFromSearch(
  search: unknown,
): string | undefined {
  let record: Record<string, unknown> | null = null;
  if (typeof search === "string") {
    const query = search.startsWith("?") ? search.slice(1) : search;
    record = Object.fromEntries(new URLSearchParams(query).entries());
  } else if (search && typeof search === "object") {
    record = search as Record<string, unknown>;
  }
  if (!record) return undefined;
  const raw = record[DEV_SITE_SEARCH_KEY];
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

/**
 * Merge a next search object with the previous validated search so `site`
 * (and optionally other keys) survive tab/filter/case updates.
 * Always returns a deterministically ordered object for Link href parity.
 */
export function preserveDevSiteSearch<T extends Record<string, unknown>>(
  prev: Record<string, unknown> | undefined | null,
  next: T,
  explicitSite?: string | null,
): T & { site?: string } {
  const site =
    (typeof explicitSite === "string" && explicitSite.trim() ? explicitSite.trim() : undefined) ??
    readDevSiteFromSearch(prev) ??
    (typeof next.site === "string" && next.site.trim() ? next.site.trim() : undefined);

  const merged = (site ? { ...next, site } : { ...next }) as T & { site?: string };
  return normalizeInternalSearch(merged);
}

/** Shared validateSearch for legacy redirect routes that only carry `site`. */
export function validateDevSiteSearch(s: Record<string, unknown>): { site?: string } {
  const site = readDevSiteFromSearch(s);
  return site ? normalizeInternalSearch({ site }) : {};
}
