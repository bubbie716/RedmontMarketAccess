import { createServerFn } from "@tanstack/react-start";

/** @deprecated Prefer terminal.functions + getTseClient. Kept for incidental imports. */
export { dollars, compact, pct } from "@/lib/format/money-display";
export { redmontMarketAccessPageDescription as terminalDescription } from "@/lib/branding/redmont-market-access-product";

export const getTerminalDescription = createServerFn({ method: "GET" }).handler(async () => {
  const { redmontMarketAccessPageDescription } = await import(
    "@/lib/branding/redmont-market-access-product"
  );
  return redmontMarketAccessPageDescription("Brokerage workspace for Redmont investors.");
});
