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
    const [{ getTerminalAccountSwitcherContext }, { isPaperTradingEnabled }] = await Promise.all([
      import("@/lib/terminal/terminal-portfolio.service"),
      import("@/server/paper-trading-mode.service"),
    ]);
    const accountContext = await getTerminalAccountSwitcherContext(user);
    const activeBusinessAccount = isPaperTradingEnabled()
      ? null
      : accountContext.businessAccounts.find(
          (account) => account.id === accountContext.activeBusinessAccountId,
        ) ?? null;

    return {
      accountName:
        activeBusinessAccount?.legalName ?? user.minecraftUsername ?? user.discordUsername,
      accountType: activeBusinessAccount ? ("Business" as const) : ("Personal" as const),
    };
  },
);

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
