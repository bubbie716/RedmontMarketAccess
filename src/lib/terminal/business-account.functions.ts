import { createServerFn } from "@tanstack/react-start";
import type { TerminalBusinessTypeCode } from "@/lib/terminal/types";

async function requireBusinessAccountUser() {
  const { requireAuth } = await import("@/server/auth.service");
  return requireAuth();
}

export const fetchTerminalAccountSwitcherContextFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireBusinessAccountUser();
    const { getTerminalAccountSwitcherContext } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    return getTerminalAccountSwitcherContext(user);
  },
);

export const fetchTerminalCurrentAccountSettingsFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireBusinessAccountUser();
    const [
      { getTerminalAccountSwitcherContext, getTerminalDepositPreferenceSettings },
      { isPaperTradingEnabled },
    ] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
    ]);
    const accountContext = await getTerminalAccountSwitcherContext(user);
    const businessAccountId = isPaperTradingEnabled()
      ? null
      : accountContext.activeBusinessAccountId;
    return getTerminalDepositPreferenceSettings(user, businessAccountId);
  },
);

export const setTerminalDefaultDepositPortfolioFn = createServerFn({ method: "POST" })
  .validator((input: { portfolioId: string | null }) => input)
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    const [
      { getTerminalAccountSwitcherContext, setTerminalDepositPreference },
      { isPaperTradingEnabled },
    ] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
    ]);
    const accountContext = await getTerminalAccountSwitcherContext(user);
    const businessAccountId = isPaperTradingEnabled()
      ? null
      : accountContext.activeBusinessAccountId;
    await setTerminalDepositPreference(user, data.portfolioId, businessAccountId);
  });

export const setTerminalAutoAddPurchasedStocksToWatchlistFn = createServerFn({ method: "POST" })
  .validator((input: { enabled: boolean }) => input)
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    const [
      { getTerminalAccountSwitcherContext, setTerminalAutoAddPurchasedStocksToWatchlist },
      { isPaperTradingEnabled },
    ] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
    ]);
    const accountContext = await getTerminalAccountSwitcherContext(user);
    const businessAccountId = isPaperTradingEnabled()
      ? null
      : accountContext.activeBusinessAccountId;
    await setTerminalAutoAddPurchasedStocksToWatchlist(user, data.enabled, businessAccountId);
  });

export const setTerminalBusinessFirmNameFn = createServerFn({ method: "POST" })
  .validator((input: { firmName: string }) => input)
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      throw new Error("Business account settings are unavailable while Paper Trading Mode is enabled.");
    }
    const { getTerminalAccountSwitcherContext, setTerminalBusinessFirmName } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    const accountContext = await getTerminalAccountSwitcherContext(user);
    if (!accountContext.activeBusinessAccountId) {
      throw new Error("Select a Business Account to update its in-game firm name.");
    }
    await setTerminalBusinessFirmName(user, data.firmName, accountContext.activeBusinessAccountId);
  });

export const setTerminalMeridianAccountFn = createServerFn({ method: "POST" })
  .validator((input: { accountNumber: string | null }) => input)
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    if (data.accountNumber !== null) {
      throw new Error("Meridian account linking is coming soon.");
    }
    const [
      { getTerminalAccountSwitcherContext },
      { isPaperTradingEnabled },
      { setMeridianAccountLink },
    ] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
      import("@/server/meridian-account-link.service"),
    ]);
    const accountContext = await getTerminalAccountSwitcherContext(user);
    const businessAccountId = isPaperTradingEnabled()
      ? null
      : accountContext.activeBusinessAccountId;
    return setMeridianAccountLink({
      user,
      accountNumber: data.accountNumber,
      businessAccountId,
    });
  });

export const fetchTerminalTransferPortfoliosFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireBusinessAccountUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) return [];
    const { listOwnedTerminalPortfolios } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    return listOwnedTerminalPortfolios(user);
  },
);

export const setActiveTerminalBusinessAccountFn = createServerFn({ method: "POST" })
  .validator((input: { businessAccountId: string | null }) => input)
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      throw new Error("Account switching is paused while Paper Trading Mode is enabled.");
    }
    const { setActiveTerminalBusinessAccount } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    return setActiveTerminalBusinessAccount(user, data.businessAccountId);
  });

export const createTerminalBusinessAccountFn = createServerFn({ method: "POST" })
  .validator(
    (input: {
      legalName: string;
      minecraftFirmName: string;
      businessType: TerminalBusinessTypeCode;
      companyDocketUrl?: string;
      description: string;
      authorizationConfirmed: boolean;
    }) => input,
  )
  .handler(async ({ data }) => {
    const user = await requireBusinessAccountUser();
    const { isPaperTradingEnabled } = await import("@/server/paper-trading-mode.service");
    if (isPaperTradingEnabled()) {
      throw new Error("Business accounts are unavailable while Paper Trading Mode is enabled.");
    }
    const { createTerminalBusinessAccount } = await import(
      "@/lib/terminal/terminal-portfolio.service"
    );
    return createTerminalBusinessAccount(user, data);
  });
