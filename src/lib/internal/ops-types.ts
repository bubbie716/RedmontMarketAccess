export type GlobalSearchResultType =
  | "user"
  | "terminal_portfolio"
  | "terminal_order"
  | "terminal_crypto_market";

export type GlobalSearchResult = {
  id: string;
  type: GlobalSearchResultType;
  label: string;
  sublabel: string;
  href: string;
  status?: string;
  amount?: string;
  date?: string;
};

