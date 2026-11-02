import type { GlobalSearchResult } from "@/lib/internal/ops-types";

export type SearchResultGroupId = "investors" | "portfolios" | "orders" | "markets";
export type SearchResultGroup = {
  id: SearchResultGroupId;
  label: string;
  results: GlobalSearchResult[];
};

const GROUPS: Array<{
  id: SearchResultGroupId;
  label: string;
  types: GlobalSearchResult["type"][];
}> = [
  { id: "investors", label: "Investors", types: ["user"] },
  { id: "portfolios", label: "Portfolios", types: ["terminal_portfolio"] },
  { id: "orders", label: "Orders", types: ["terminal_order"] },
  { id: "markets", label: "Crypto markets", types: ["terminal_crypto_market"] },
];

/** Redmont Market Access internal search groups only the records this console can manage. */
export function groupOpsSearchResults(results: GlobalSearchResult[]): SearchResultGroup[] {
  return GROUPS.map(({ id, label, types }) => ({
    id,
    label,
    results: results.filter((row) => types.includes(row.type)),
  })).filter((group) => group.results.length > 0);
}

export const SEARCH_GROUP_PRIMARY_LIMIT = 5;

export function visibleGroupResults(
  group: SearchResultGroup,
  expanded: boolean,
): { visible: GlobalSearchResult[]; hiddenCount: number } {
  if (expanded || group.results.length <= SEARCH_GROUP_PRIMARY_LIMIT) {
    return { visible: group.results, hiddenCount: 0 };
  }
  return {
    visible: group.results.slice(0, SEARCH_GROUP_PRIMARY_LIMIT),
    hiddenCount: group.results.length - SEARCH_GROUP_PRIMARY_LIMIT,
  };
}
