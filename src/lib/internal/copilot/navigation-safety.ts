/** Redmont Market Access operator navigation is limited to the Redmont Market Access console. */
import type { SiteKey } from "@/config/sites";
import { withInternalSiteSearch } from "@/lib/internal/internal-route-search";
import { parseInternalSearchHref } from "@/lib/internal/navigate-internal-search-href";
import type { RobinhoodUser } from "@/lib/auth/types";
import type { AdminCopilotNavigationIntent } from "@/lib/internal/copilot/types";

const BLOCKED_SCHEMES = /^(https?:|javascript:|data:|mailto:|file:)/i;

export function isCanonicalInternalPath(to: string): boolean {
  const path = to.trim();
  return (
    (path === "/internal" || path.startsWith("/internal/terminal")) &&
    !path.includes("://") &&
    !BLOCKED_SCHEMES.test(path) &&
    !path.includes("\\") &&
    !path.includes("..")
  );
}

export function resolveSiteKeyForInternalDestination(_pathname: string, _requestedSite: string): SiteKey {
  return "terminal";
}

export function createSafeNavigationIntent(input: {
  href: string;
  siteKey?: string;
  reason: string;
  entityType: string;
  entityId: string;
  from?: string | null;
  section?: string;
}): AdminCopilotNavigationIntent | null {
  if (BLOCKED_SCHEMES.test(input.href.trim())) return null;
  const parsed = parseInternalSearchHref(input.href, "terminal");
  if (!parsed || !isCanonicalInternalPath(parsed.to)) return null;

  const search: Record<string, string> = { ...parsed.search };
  if (input.section) search.section = input.section;
  if (input.from?.startsWith("/internal/terminal")) search.from = input.from;
  const canonicalSearch = withInternalSiteSearch(search, "terminal");

  return {
    kind: "navigate",
    to: parsed.to,
    search: Object.fromEntries(
      Object.entries(canonicalSearch).filter(([, value]) => value != null).map(([key, value]) => [key, String(value)]),
    ),
    reason: input.reason,
    entityType: input.entityType,
    entityId: input.entityId,
  };
}

export function validateNavigationIntent(
  intent: AdminCopilotNavigationIntent,
  opts: { siteKey: SiteKey; user: RobinhoodUser | null },
): { ok: true; intent: AdminCopilotNavigationIntent } | { ok: false; reason: string } {
  if (intent.kind !== "navigate" || !isCanonicalInternalPath(intent.to)) {
    return { ok: false, reason: "Destination must be a Redmont Market Access internal page." };
  }
  if (
    BLOCKED_SCHEMES.test(intent.to) ||
    Object.values(intent.search).some((value) => BLOCKED_SCHEMES.test(value))
  ) {
    return { ok: false, reason: "External destinations are not allowed." };
  }
  if (opts.siteKey !== "terminal" || (opts.user && !opts.user.internalAccess)) {
    return { ok: false, reason: "You do not have access to the Redmont Market Access operator console." };
  }
  const search = Object.fromEntries(
    Object.entries(withInternalSiteSearch({ ...intent.search }, "terminal"))
      .filter(([, value]) => value != null)
      .map(([key, value]) => [key, String(value)]),
  );
  return { ok: true, intent: { ...intent, to: intent.to.replace(/\/$/, "") || intent.to, search } };
}
