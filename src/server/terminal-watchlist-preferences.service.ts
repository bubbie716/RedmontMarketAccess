async function maybeAddPurchasedSecurity(
  userId: string,
  symbol: string,
  instrumentKind: "STOCK" | "BOND" | "FUTURES",
  account: { portfolioId: string } | { businessAccountId: string | null },
): Promise<void> {
  try {
    const { isDatabaseConfigured, prisma } = await import("@/server/db");
    if (!isDatabaseConfigured()) return;

    let enabled = true;
    let businessAccountId: string | null;
    if ("portfolioId" in account) {
      const portfolio = await prisma.terminalPortfolio.findUnique({
        where: { id: account.portfolioId },
        select: { ownerType: true, ownerUserId: true, businessAccountId: true },
      });
      if (!portfolio) return;
      if (
        portfolio.businessAccountId
          ? portfolio.ownerType !== "BUSINESS"
          : portfolio.ownerType !== "PERSONAL" || portfolio.ownerUserId !== userId
      ) return;
      businessAccountId = portfolio.businessAccountId;
    } else {
      businessAccountId = account.businessAccountId;
    }

    if (businessAccountId) {
      const businessAccount = await prisma.terminalBusinessAccount.findFirst({
        where: { id: businessAccountId, ownerUserId: userId },
        select: { autoAddPurchasedStocksToWatchlist: true },
      });
      if (!businessAccount) return;
      enabled = businessAccount.autoAddPurchasedStocksToWatchlist;
    } else {
      const settings = await prisma.userTerminalSettings.findUnique({
        where: { userId },
        select: { autoAddPurchasedStocksToWatchlist: true },
      });
      enabled = settings?.autoAddPurchasedStocksToWatchlist ?? true;
    }

    if (!enabled) return;
    const { addPurchasedSecurityToDefaultWatchlist } = await import(
      "@/lib/terminal/terminal-local.service"
    );
    await addPurchasedSecurityToDefaultWatchlist(userId, symbol, businessAccountId, instrumentKind);
  } catch (error) {
    // A watchlist write must never interrupt settlement of a successful fill.
    console.warn("Could not auto-add purchased security to the watchlist", {
      userId,
      symbol,
      instrumentKind,
      error,
    });
  }
}

/** Best-effort watchlist update after a live security buy has actually filled. */
export function maybeAddPurchasedSecurityToWatchlist(
  userId: string,
  portfolioId: string,
  symbol: string,
  instrumentKind: "STOCK" | "BOND" | "FUTURES",
): Promise<void> {
  return maybeAddPurchasedSecurity(userId, symbol, instrumentKind, { portfolioId });
}

/** Paper portfolios are isolated from the live portfolio table and use personal settings. */
export function maybeAddPaperSecurityPurchaseToWatchlist(
  userId: string,
  symbol: string,
  instrumentKind: "STOCK" | "BOND",
): Promise<void> {
  return maybeAddPurchasedSecurity(userId, symbol, instrumentKind, { businessAccountId: null });
}
