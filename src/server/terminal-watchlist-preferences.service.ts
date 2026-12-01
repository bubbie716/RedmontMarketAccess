async function maybeAddPurchasedStock(
  userId: string,
  symbol: string,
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
    const { addPurchasedStockToDefaultWatchlist } = await import(
      "@/lib/terminal/terminal-local.service"
    );
    await addPurchasedStockToDefaultWatchlist(userId, symbol, businessAccountId);
  } catch (error) {
    // A watchlist write must never interrupt settlement of a successful fill.
    console.warn("Could not auto-add purchased stock to the watchlist", { userId, symbol, error });
  }
}

/** Best-effort watchlist update after a live stock buy has actually filled. */
export function maybeAddPurchasedStockToWatchlist(
  userId: string,
  portfolioId: string,
  symbol: string,
): Promise<void> {
  return maybeAddPurchasedStock(userId, symbol, { portfolioId });
}

/** Paper portfolios are isolated from the live portfolio table and use personal settings. */
export function maybeAddPaperStockPurchaseToWatchlist(userId: string, symbol: string): Promise<void> {
  return maybeAddPurchasedStock(userId, symbol, { businessAccountId: null });
}
