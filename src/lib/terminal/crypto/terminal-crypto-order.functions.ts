/**
 * Server functions for Redmont Market Access fictional crypto preview + submit.
 * Launch assets are activated by the go-live migration; DRAFT assets still reject.
 * UI Lab uses demonstration fixtures only and never mutates production crypto tables.
 *
 */
import { createServerFn } from "@tanstack/react-start";
import type {
  CryptoOrderPreviewInput,
  CryptoOrderPreviewResult,
  CryptoOrderSubmitInput,
} from "./crypto-order-types";
import {
  CRYPTO_ORDER_RATE_LIMIT_PER_MIN,
  CryptoOrderError,
  customerMessageForCode,
} from "./crypto-order-types";
import { logUnexpectedCryptoOrderFailure } from "./crypto-pricing-error-map";
import {
  TERMINAL_PUBLIC_CRYPTO_ENABLED,
  TERMINAL_PUBLIC_CRYPTO_UNAVAILABLE_MESSAGE,
} from "./crypto-public-access";

async function requireActor() {
  const { requireAuth } = await import("@/server/auth.service");
  return requireAuth();
}

function toClientError(error: unknown): {
  ok: false;
  code: string;
  message: string;
  details?: Record<string, string>;
  preview?: CryptoOrderPreviewResult;
} {
  if (error instanceof CryptoOrderError) {
    if (error.code === "INTERNAL_FAILURE") {
      logUnexpectedCryptoOrderFailure("terminalCryptoOrderFn", error);
    }
    return {
      ok: false,
      code: error.code,
      message: error.customerMessage,
      details: error.details,
      preview: error.preview,
    };
  }
  if (error instanceof Error) {
    if (error.message === "RATE_LIMITED") {
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: customerMessageForCode("RATE_LIMITED"),
      };
    }
  }
  logUnexpectedCryptoOrderFailure("terminalCryptoOrderFn", error);
  return {
    ok: false,
    code: "INTERNAL_FAILURE",
    message: customerMessageForCode("INTERNAL_FAILURE"),
  };
}

/** Preview and submission use the standalone Redmont Market Access session and market rules. */
export const previewTerminalCryptoOrderFn = createServerFn({ method: "POST" })
  .inputValidator((input: CryptoOrderPreviewInput) => input)
  .handler(async ({ data }) => {
    const user = await requireActor();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return {
        ok: false as const,
        code: "CRYPTO_UNAVAILABLE",
        message: TERMINAL_PUBLIC_CRYPTO_UNAVAILABLE_MESSAGE,
      };
    }
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { previewUiLabCryptoOrder } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      return previewUiLabCryptoOrder(data, { userKey: user.id });
    }

    try {
      const { previewTerminalCryptoOrder } = await import(
        "@/lib/terminal/crypto/terminal-crypto-preview.service"
      );
      const preview = await previewTerminalCryptoOrder(user, data);
      return { ok: true as const, preview };
    } catch (error) {
      return toClientError(error);
    }
  });

export const submitTerminalCryptoOrderFn = createServerFn({ method: "POST" })
  .inputValidator((input: CryptoOrderSubmitInput) => input)
  .handler(async ({ data }) => {
    const user = await requireActor();
    if (!TERMINAL_PUBLIC_CRYPTO_ENABLED) {
      return {
        ok: false as const,
        code: "CRYPTO_UNAVAILABLE",
        message: TERMINAL_PUBLIC_CRYPTO_UNAVAILABLE_MESSAGE,
      };
    }
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { submitUiLabCryptoOrder } = await import(
        "@/lib/terminal/ui-lab/ui-lab-crypto-fixtures"
      );
      return submitUiLabCryptoOrder(data, { userKey: user.id });
    }

    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Terminal crypto order");

    try {
      const { assertUserRateLimit } = await import("@/server/rate-limit.service");
      assertUserRateLimit(user.id, "terminal-crypto-order", CRYPTO_ORDER_RATE_LIMIT_PER_MIN, 60_000);

      const { submitTerminalCryptoOrder } = await import(
        "@/lib/terminal/crypto/terminal-crypto-execution.service"
      );
      const result = await submitTerminalCryptoOrder(user, data);
      return result;
    } catch (error) {
      return toClientError(error);
    }
  });
