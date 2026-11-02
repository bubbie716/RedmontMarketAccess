/** Search helpers used by Redmont Market Access's internal operations console. */

import { preserveDevSiteSearch } from "@/lib/site/preserve-dev-site-search";
import {
  buildListReturnPath,
  toCaseRecordSearchParams,
  toRecordWorkspaceSearchParams,
} from "@/lib/internal/record-workspace-search";

/** Merge localhost `?site=` into internal Link/search payloads in canonical order. */
export function withInternalSiteSearch<T extends Record<string, unknown>>(
  base: T,
  site?: string | null,
): T & { site?: string } {
  return preserveDevSiteSearch(null, base, site);
}

export {
  normalizeInternalSearch,
  serializeInternalSearch,
} from "@/lib/internal/normalize-internal-search";
export { buildListReturnPath, toCaseRecordSearchParams, toRecordWorkspaceSearchParams };

export const INTERNAL_TERMINAL_PORTFOLIO_WORKSPACE_SEARCH = {
  tab: "overview" as const,
};

export const INTERNAL_TERMINAL_ORDER_RECORD_SEARCH = {} as const;

export const INTERNAL_TERMINAL_CRYPTO_WORKSPACE_SEARCH = {
  tab: "overview" as const,
};
