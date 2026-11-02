/** URL state for Redmont Market Access's internal portfolio, order, and crypto records. */

import {
  normalizeInternalSearch,
  serializeInternalSearch,
} from "@/lib/internal/normalize-internal-search";

export const RECORD_PRIMARY_TABS = ["overview", "activity", "more"] as const;
export type RecordPrimaryTab = (typeof RECORD_PRIMARY_TABS)[number];

export const RECORD_ACTIVITY_FILTERS = [
  "all",
  "status",
  "orders",
  "fees",
  "operator",
  "cash",
] as const;
export type RecordActivityFilter = (typeof RECORD_ACTIVITY_FILTERS)[number];

export type RecordWorkspaceSearch = {
  tab: RecordPrimaryTab;
  section?: string;
  filter?: RecordActivityFilter;
  from?: string;
  site?: string;
  cryptoOpsScenario?: string;
};

export type TransactionRecordSearch = {
  section?: string;
  from?: string;
  site?: string;
};

export type CaseRecordSearch = TransactionRecordSearch;

type WorkspaceMapping = {
  tab: RecordPrimaryTab;
  section?: string;
  filter?: RecordActivityFilter;
};

const PORTFOLIO_LEGACY_TAB_MAP: Record<string, WorkspaceMapping> = {
  overview: { tab: "overview" },
  holdings: { tab: "overview", section: "holdings" },
  orders: { tab: "overview", section: "orders" },
  related: { tab: "overview", section: "related" },
  activity: { tab: "activity" },
  timeline: { tab: "activity" },
  cash: { tab: "activity", filter: "cash" },
  ownership: { tab: "more", section: "ownership" },
  status: { tab: "more", section: "status" },
  technical: { tab: "more", section: "technical" },
  audit: { tab: "more", section: "audit" },
  notes: { tab: "more", section: "notes" },
};

const CRYPTO_ASSET_LEGACY_TAB_MAP: Record<string, WorkspaceMapping> = {
  overview: { tab: "overview" },
  summary: { tab: "overview", section: "summary" },
  reserves: { tab: "overview", section: "reserves" },
  integrity: { tab: "overview", section: "integrity" },
  activity: { tab: "activity" },
  timeline: { tab: "activity" },
  status: { tab: "activity", filter: "status" },
  orders: { tab: "activity", filter: "orders" },
  fees: { tab: "more", section: "fees" },
  settlements: { tab: "more", section: "settlements" },
  ledger: { tab: "more", section: "ledger" },
  candles: { tab: "more", section: "candles" },
  technical: { tab: "more", section: "technical" },
  more: { tab: "more" },
};

const ORDER_LEGACY_SECTION_MAP: Record<string, string> = {
  overview: "summary",
  summary: "summary",
  lifecycle: "lifecycle",
  fill: "fill",
  fills: "fill",
  related: "related",
  "related-records": "related",
  audit: "audit",
  notes: "notes",
  technical: "technical",
};

const SAFE_FROM_RE = /^\/internal(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?(?:\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?(?:#[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$/;

export function isSafeInternalFrom(from: string | undefined | null): from is string {
  if (!from || typeof from !== "string") return false;
  if (from.includes("//") || from.includes("\\")) return false;
  return SAFE_FROM_RE.test(from);
}

function parseRecordActivityFilter(value: unknown): RecordActivityFilter | undefined {
  return typeof value === "string" && (RECORD_ACTIVITY_FILTERS as readonly string[]).includes(value)
    ? (value as RecordActivityFilter)
    : undefined;
}

function normalizeRecordWorkspaceSearch(
  search: Record<string, unknown> | undefined | null,
  legacyMap: Record<string, WorkspaceMapping>,
): RecordWorkspaceSearch {
  const input = search && typeof search === "object" ? search : {};
  const rawTab = typeof input.tab === "string" ? input.tab : undefined;
  const mapped = rawTab ? legacyMap[rawTab] : undefined;
  const tab = (RECORD_PRIMARY_TABS as readonly string[]).includes(rawTab ?? "")
    ? (rawTab as RecordPrimaryTab)
    : mapped?.tab ?? "overview";

  const result: RecordWorkspaceSearch = { tab };
  const section = typeof input.section === "string" && input.section.length > 0
    ? input.section
    : mapped?.section;
  const filter = parseRecordActivityFilter(input.filter) ?? mapped?.filter;
  if (section) result.section = section;
  if (filter && filter !== "all") result.filter = filter;
  if (isSafeInternalFrom(typeof input.from === "string" ? input.from : undefined)) {
    result.from = input.from as string;
  }
  if (typeof input.site === "string" && input.site.trim()) result.site = input.site.trim();
  if (typeof input.cryptoOpsScenario === "string" && input.cryptoOpsScenario.trim()) {
    result.cryptoOpsScenario = input.cryptoOpsScenario.trim();
  }
  return result;
}

export function parseTerminalPortfolioWorkspaceSearch(
  search: Record<string, unknown> | undefined | null,
): RecordWorkspaceSearch {
  return normalizeRecordWorkspaceSearch(search, PORTFOLIO_LEGACY_TAB_MAP);
}

export function parseTerminalCryptoWorkspaceSearch(
  search: Record<string, unknown> | undefined | null,
): RecordWorkspaceSearch {
  return normalizeRecordWorkspaceSearch(search, CRYPTO_ASSET_LEGACY_TAB_MAP);
}

export function parseTerminalOrderRecordSearch(
  search: Record<string, unknown> | undefined | null,
): CaseRecordSearch {
  const input = search && typeof search === "object" ? search : {};
  const rawTab = typeof input.tab === "string" ? input.tab : undefined;
  const rawSection = typeof input.section === "string" && input.section.length > 0
    ? input.section
    : rawTab
      ? ORDER_LEGACY_SECTION_MAP[rawTab]
      : undefined;
  const result: CaseRecordSearch = {};
  if (rawSection && rawSection !== "summary" && rawSection !== "overview") {
    result.section = rawSection;
  }
  if (isSafeInternalFrom(typeof input.from === "string" ? input.from : undefined)) {
    result.from = input.from as string;
  }
  if (typeof input.site === "string" && input.site.trim()) result.site = input.site.trim();
  return result;
}

export function toRecordWorkspaceSearchParams(state: {
  tab?: RecordPrimaryTab | string;
  section?: string | null;
  filter?: RecordActivityFilter | string | null;
  from?: string | null;
  site?: string | null;
  cryptoOpsScenario?: string | null;
}): Record<string, string> {
  const out: Record<string, string> = {
    tab: state.tab && (RECORD_PRIMARY_TABS as readonly string[]).includes(state.tab)
      ? state.tab
      : "overview",
  };
  if (state.section) out.section = state.section;
  if (state.filter && state.filter !== "all") out.filter = state.filter;
  if (isSafeInternalFrom(state.from ?? undefined)) out.from = state.from!;
  if (state.site) out.site = state.site;
  if (state.cryptoOpsScenario) out.cryptoOpsScenario = state.cryptoOpsScenario;
  return normalizeInternalSearch(out) as Record<string, string>;
}

export function toCaseRecordSearchParams(state: {
  section?: string | null;
  from?: string | null;
  site?: string | null;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (state.section && state.section !== "summary" && state.section !== "overview") {
    out.section = state.section;
  }
  if (isSafeInternalFrom(state.from ?? undefined)) out.from = state.from!;
  if (state.site) out.site = state.site;
  return normalizeInternalSearch(out) as Record<string, string>;
}

export function recordSectionId(section: string): string {
  return `record-section-${section}`;
}

export function buildListReturnPath(
  pathname: string,
  params: Record<string, string | undefined | null>,
): string {
  if (!pathname.startsWith("/internal")) return "/internal";
  const query = serializeInternalSearch(params as Record<string, unknown>);
  return query ? `${pathname}?${query}` : pathname;
}
