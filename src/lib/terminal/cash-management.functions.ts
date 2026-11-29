import { createServerFn } from "@tanstack/react-start";

async function requireCashManagementUser() {
  const { requireAuth } = await import("@/server/auth.service");
  return requireAuth();
}

export const getTerminalCashManagementStateFn = createServerFn({ method: "GET" })
  .validator((input?: { portfolioId?: string | null; allowAnyOwnedPortfolio?: boolean }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      const { getPaperCashManagementState } = await import("@/server/terminal-paper-trading.service");
      return getPaperCashManagementState(user, data.portfolioId);
    }
    const { getTerminalCashManagementState } = await import(
      "@/server/terminal-cash-management.service"
    );
    return getTerminalCashManagementState(user, data.portfolioId, data.allowAnyOwnedPortfolio);
  });

export const fetchTerminalCashFlowFn = createServerFn({ method: "GET" })
  .validator((input?: { portfolioId?: string | null }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      const { getPaperCashFlow } = await import("@/server/terminal-paper-trading.service");
      return getPaperCashFlow(user, data.portfolioId);
    }
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) return [];
    const { getTerminalCashFlowActivity } = await import(
      "@/server/terminal-cash-management.service"
    );
    return getTerminalCashFlowActivity(user, data.portfolioId);
  });

export const startMinecraftVerificationFn = createServerFn({ method: "POST" })
  .validator((input: { minecraftUsername: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { assertLiveCashOperationsEnabled } = await import("@/server/paper-trading-mode.service");
    assertLiveCashOperationsEnabled();
    const { startMinecraftVerification } = await import(
      "@/server/terminal-cash-management.service"
    );
    return startMinecraftVerification(user, data);
  });

export const getMinecraftVerificationStateFn = createServerFn({ method: "GET" })
  .validator((input?: { challengeId?: string }) => input ?? {})
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { assertLiveCashOperationsEnabled } = await import("@/server/paper-trading-mode.service");
    assertLiveCashOperationsEnabled();
    const { getMinecraftVerificationState } = await import(
      "@/server/terminal-cash-management.service"
    );
    const result = await getMinecraftVerificationState(user, data.challengeId);
    if (result.verified) {
      const [{ loadRobinhoodUserById }, { setSessionUserCacheForCurrentRequest }] =
        await Promise.all([
          import("@/server/robinhood-user.service"),
          import("@/server/auth.service"),
        ]);
      const refreshed = await loadRobinhoodUserById(user.id);
      if (refreshed) setSessionUserCacheForCurrentRequest(refreshed);
    }
    return result;
  });

export const checkMinecraftVerificationNowFn = createServerFn({ method: "POST" })
  .validator((input: { challengeId: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { assertLiveCashOperationsEnabled } = await import("@/server/paper-trading-mode.service");
    assertLiveCashOperationsEnabled();
    const { checkMinecraftVerificationNow } = await import(
      "@/server/terminal-cash-management.service"
    );
    return checkMinecraftVerificationNow(user, data.challengeId);
  });

export const createTerminalDepositInstructionFn = createServerFn({ method: "POST" })
  .validator((input: { portfolioId: string; amount: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { assertLiveCashOperationsEnabled } = await import("@/server/paper-trading-mode.service");
    assertLiveCashOperationsEnabled();
    const { createTerminalDepositInstruction } = await import(
      "@/server/terminal-cash-management.service"
    );
    return createTerminalDepositInstruction(user, data);
  });

export const cancelTerminalDepositInstructionFn = createServerFn({ method: "POST" })
  .validator((input: { instructionId: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { cancelTerminalDepositInstruction } = await import(
      "@/server/terminal-cash-management.service"
    );
    return cancelTerminalDepositInstruction(user, data);
  });

export const requestTerminalWithdrawalFn = createServerFn({ method: "POST" })
  .validator((input: { portfolioId: string; amount: string; destination?: "PLAYER" | "MERIDIAN" }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { createManualWithdrawalRequest } = await import(
      "@/server/terminal-cash-management.service"
    );
    return createManualWithdrawalRequest(user, data);
  });

export const cancelTerminalWithdrawalFn = createServerFn({ method: "POST" })
  .validator((input: { requestId: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { cancelManualWithdrawalRequest } = await import(
      "@/server/terminal-cash-management.service"
    );
    return cancelManualWithdrawalRequest(user, data);
  });

export const fetchTerminalWithdrawalOptionsFn = createServerFn({ method: "GET" })
  .validator((input: { portfolioId: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { getMeridianLinkForPortfolio } = await import(
      "@/server/meridian-account-link.service"
    );
    const linked = await getMeridianLinkForPortfolio(user.id, data.portfolioId);
    return {
      meridianAvailable: linked.destination === "MERIDIAN",
      meridianLast4: linked.last4,
      meridianRecipientName: linked.recipientName,
    };
  });

export const transferTerminalCashFn = createServerFn({ method: "POST" })
  .validator(
    (input: { fromPortfolioId: string; toPortfolioId: string; amount: string }) => input,
  )
  .handler(async ({ data }) => {
    const user = await requireCashManagementUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      const { transferPaperCashBetweenPortfolios } = await import("@/server/terminal-paper-trading.service");
      return transferPaperCashBetweenPortfolios(user, data);
    }
    const { transferCashBetweenPortfolios } = await import(
      "@/server/terminal-cash-management.service"
    );
    return transferCashBetweenPortfolios(user, data);
  });
