import { createServerFn } from "@tanstack/react-start";
import type {
  CreateScheduledTradeInput,
  ScheduledTradePreviewInput,
} from "@/lib/terminal/scheduled-trade-types";
import { isTerminalCryptoSymbol } from "@/lib/terminal/crypto/crypto-symbols";

async function requireTerminalUser() {
  const { isUiLabMode, getUiLabUserIfEnabled } = await import("@/lib/auth/ui-lab");
  if (isUiLabMode()) {
    const labUser = getUiLabUserIfEnabled();
    if (labUser) return labUser;
  }
  const { requireAuth } = await import("@/server/auth.service");
  return requireAuth();
}

export const previewScheduledTradeFn = createServerFn({ method: "POST" })
  .validator((input: ScheduledTradePreviewInput) => input)
  .handler(async ({ data }) => {
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) throw new Error("Scheduled live trades are unavailable while paper trading is enabled.");
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { previewUiLabScheduledTrade } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      return previewUiLabScheduledTrade(data);
    }
    const user = await requireTerminalUser();
    const { previewCreateScheduledTrade } = await import(
      "@/server/terminal-scheduled-trade.service"
    );
    return previewCreateScheduledTrade(user, data);
  });

export const createScheduledTradeFn = createServerFn({ method: "POST" })
  .validator(
    (
      input: CreateScheduledTradeInput & {
        uiLabScenario?: string;
      },
    ) => input,
  )
  .handler(async ({ data }) => {
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) throw new Error("Scheduled live trades are unavailable while paper trading is enabled.");
    if (
      data.instrumentKind === "CRYPTO" ||
      isTerminalCryptoSymbol(data.symbol.trim().toUpperCase())
    ) {
      throw new Error("BAD_REQUEST:This symbol is not available for scheduled trades.");
    }
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { mockUiLabScheduledTradeCreate } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      const { uiLabScenario, ...payload } = data;
      return mockUiLabScheduledTradeCreate(
        payload,
        (uiLabScenario as import("@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures").UiLabScheduledTradeScenario) ??
          "success",
      );
    }

    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Scheduled trade creation");

    const user = await requireTerminalUser();
    const { assertUserRateLimit } = await import("@/server/rate-limit.service");
    await assertUserRateLimit(user.id, "terminal-scheduled-trade", 20, 60_000);

    const { createScheduledTrade } = await import("@/server/terminal-scheduled-trade.service");
    const { uiLabScenario: _ignored, ...payload } = data;
    void _ignored;
    return createScheduledTrade(user, payload);
  });

export const fetchScheduledTradesFn = createServerFn({ method: "GET" })
  .validator((portfolioId: string | undefined) => portfolioId)
  .handler(async ({ data: portfolioId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { listUiLabScheduledTrades } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      return listUiLabScheduledTrades(portfolioId).filter(
        (row) => row.instrumentKind !== "CRYPTO",
      );
    }
    const user = await requireTerminalUser();
    const { listScheduledTradesForUser } = await import(
      "@/server/terminal-scheduled-trade.service"
    );
    return (await listScheduledTradesForUser(user, portfolioId)).filter(
      (row) => row.instrumentKind !== "CRYPTO",
    );
  });

export const fetchScheduledTradeDetailFn = createServerFn({ method: "GET" })
  .validator((instructionId: string) => instructionId)
  .handler(async ({ data: instructionId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { getUiLabScheduledTradeDetail } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      const row = getUiLabScheduledTradeDetail(instructionId);
      if (!row) throw new Error("NOT_FOUND");
      if (row.instrumentKind === "CRYPTO") throw new Error("NOT_FOUND");
      return row;
    }
    const user = await requireTerminalUser();
    const { getScheduledTradeDetail } = await import(
      "@/server/terminal-scheduled-trade.service"
    );
    const detail = await getScheduledTradeDetail(user, instructionId);
    if (detail.instrumentKind === "CRYPTO") throw new Error("NOT_FOUND");
    return detail;
  });

export const pauseScheduledTradeFn = createServerFn({ method: "POST" })
  .validator((instructionId: string) => instructionId)
  .handler(async ({ data: instructionId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { mockUiLabScheduledTradePause } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      return mockUiLabScheduledTradePause(instructionId);
    }
    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Scheduled trade pause");
    const user = await requireTerminalUser();
    const { pauseScheduledTrade } = await import("@/server/terminal-scheduled-trade.service");
    return pauseScheduledTrade(user, instructionId);
  });

export const resumeScheduledTradeFn = createServerFn({ method: "POST" })
  .validator((instructionId: string) => instructionId)
  .handler(async ({ data: instructionId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { mockUiLabScheduledTradeResume } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      return mockUiLabScheduledTradeResume(instructionId);
    }
    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Scheduled trade resume");
    const user = await requireTerminalUser();
    const { resumeScheduledTrade } = await import("@/server/terminal-scheduled-trade.service");
    return resumeScheduledTrade(user, instructionId);
  });

export const cancelScheduledTradeFn = createServerFn({ method: "POST" })
  .validator((instructionId: string) => instructionId)
  .handler(async ({ data: instructionId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { mockUiLabScheduledTradeCancel } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      return mockUiLabScheduledTradeCancel(instructionId);
    }
    const { assertNotUiLabMutation } = await import("@/lib/internal/ui-lab-mutation-gate");
    assertNotUiLabMutation("Scheduled trade cancel");
    const user = await requireTerminalUser();
    const { cancelScheduledTrade } = await import("@/server/terminal-scheduled-trade.service");
    return cancelScheduledTrade(user, instructionId);
  });

export const fetchScheduledTradeOccurrencesFn = createServerFn({ method: "GET" })
  .validator((instructionId: string) => instructionId)
  .handler(async ({ data: instructionId }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { getUiLabScheduledTradeDetail } = await import(
        "@/lib/terminal/ui-lab/ui-lab-scheduled-trade-fixtures"
      );
      const row = getUiLabScheduledTradeDetail(instructionId);
      if (row?.instrumentKind === "CRYPTO") throw new Error("NOT_FOUND");
      return row?.recentOccurrences ?? [];
    }
    const user = await requireTerminalUser();
    const service = await import(
      "@/server/terminal-scheduled-trade.service"
    );
    const detail = await service.getScheduledTradeDetail(user, instructionId);
    if (detail.instrumentKind === "CRYPTO") throw new Error("NOT_FOUND");
    return service.listScheduledTradeOccurrences(user, instructionId);
  });
