/**
 * Terminal ops environment / TSE connection presentation.
 * Centralizes live · UI Lab demonstration · unavailable · degraded labeling.
 */
import { isUiLabMode } from "@/lib/auth/ui-lab";
import { resolveTerminalTseMode } from "@/lib/terminal/tse-client";
import type { TseDataSourceMode } from "@/lib/terminal/types";

export type TerminalOpsConnectionState = "live" | "mock" | "unavailable" | "degraded";

export type TerminalOpsCryptoMarketsStatus = "active" | "not_activated" | "draft" | "demonstration";

export type TerminalOpsEnvironmentStatus = {
  connectionState: TerminalOpsConnectionState;
  mode: TseDataSourceMode;
  label: string;
  detail: string;
  isDemonstration: boolean;
  marketDataTrustworthy: boolean;
  ordersMutable: boolean;
  adapterName: string;
  endpointHost: string | null;
  lastCheckedAt: string;
  /** Informational TSE/crypto ops banner — lifecycle controls live under /internal/terminal/crypto. */
  cryptoMarketsStatus: TerminalOpsCryptoMarketsStatus;
  cryptoMarketsLabel: string;
  cryptoMarketsDetail: string;
};

export function resolveTerminalOpsEnvironmentStatus(
  now = new Date(),
): TerminalOpsEnvironmentStatus {
  const mode = resolveTerminalTseMode();
  const uiLab = isUiLabMode();
  const lastCheckedAt = now.toISOString();

  const crypto = uiLab
    ? {
        cryptoMarketsStatus: "demonstration" as const,
        cryptoMarketsLabel: "Crypto markets · demonstration",
        cryptoMarketsDetail:
          "UI Lab demonstration crypto only. Not production balances. No admin activate controls in this view.",
      }
    : {
        cryptoMarketsStatus: "active" as const,
        cryptoMarketsLabel: "Crypto markets · Live",
        cryptoMarketsDetail:
          "Launch assets RMFC / NVA / VLT are activated for customer trading (go-live migration). Halt, redemption-only, and resume remain under /internal/terminal/crypto.",
      };

  if (uiLab) {
    return {
      connectionState: "mock",
      mode: "mock",
      label: "UI Lab · demonstration",
      detail: "Demonstration data only. Not live market quotes. No real orders will be submitted.",
      isDemonstration: true,
      marketDataTrustworthy: false,
      // Mock/UI Lab never submit real (or pretend-live) order mutations.
      ordersMutable: false,
      adapterName: "UiLabDemonstrationTseClient",
      endpointHost: null,
      lastCheckedAt,
      ...crypto,
    };
  }

  if (mode === "live") {
    return {
      connectionState: "unavailable",
      mode: "live",
      label: "Live mode unavailable",
      detail:
        "Live market mode is configured, but the Redmont market adapter is not implemented. Market data and order submission remain unavailable.",
      isDemonstration: false,
      marketDataTrustworthy: false,
      ordersMutable: false,
      adapterName: "UnavailableTseClient",
      endpointHost: safeEndpointHost(),
      lastCheckedAt,
      ...crypto,
    };
  }

  return {
    connectionState: "unavailable",
    mode: "unavailable",
    label: "TSE unavailable",
    detail:
      "Redmont Market Access uses an unavailable market client until a live Redmont adapter is wired. Portfolio metadata may still be visible.",
    isDemonstration: false,
    marketDataTrustworthy: false,
    ordersMutable: false,
    adapterName: "UnavailableTseClient",
    endpointHost: safeEndpointHost(),
    lastCheckedAt,
    ...crypto,
  };
}

function safeEndpointHost(): string | null {
  const raw =
    (typeof process !== "undefined" && process.env.REDMONT_MARKET_API_URL) ||
    "";
  if (!raw.trim()) return null;
  try {
    return new URL(raw).host;
  } catch {
    return null;
  }
}
