/**
 * Resolve Terminal TSE data-source mode.
 * - `unavailable`: honest offline state; orders disabled (default for all environments)
 * - `live`: server-side Redmont/TSE market-data and order adapter
 * - `mock`: not a normal runtime mode — rejected unless an explicit test/UI Lab path opts in
 *
 * Control via server-only `ROBINHOOD_MARKET_MODE`. Do not rely on `VITE_ROBINHOOD_MARKET_MODE`
 * for server behavior (kept only as a deprecated fallback read during cleanup).
 */
import type { TseClient, TseClientContext, TseDataSourceMode } from "@/lib/terminal/types";
import { UnavailableTseClient } from "@/lib/terminal/unavailable-tse-client";
import { RedmontTseClient } from "@/lib/terminal/redmont-tse-client";

export function resolveTerminalTseMode(): TseDataSourceMode {
  const raw =
    (typeof process !== "undefined" && process.env.ROBINHOOD_MARKET_MODE) ||
    (typeof process !== "undefined" && process.env.VITE_ROBINHOOD_MARKET_MODE) ||
    "";

  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "unavailable" || normalized === "live") {
    return normalized;
  }
  // Explicit `mock` is ignored for normal runtime — fail closed to unavailable.
  // UI Lab demonstration data is gated separately via isUiLabMode().
  return "unavailable";
}

const scopedClients = new Map<string, TseClient>();

export function createTseClient(
  context: TseClientContext = { userId: "anonymous" },
  mode = resolveTerminalTseMode(),
): TseClient {
  if (mode === "live") return new RedmontTseClient(context);
  return new UnavailableTseClient();
}

/**
 * Account-scoped market client. Market credentials remain server-only.
 */
export function getTseClient(context: TseClientContext): TseClient {
  const mode = resolveTerminalTseMode();
  const key = `${mode}:${context.userId}`;
  let client = scopedClients.get(key);
  if (!client) {
    client = createTseClient(context, mode);
    scopedClients.set(key, client);
  }
  return client;
}

/** Test helper — clear all account-scoped clients between cases. */
export function resetTseClientForTests() {
  scopedClients.clear();
}
