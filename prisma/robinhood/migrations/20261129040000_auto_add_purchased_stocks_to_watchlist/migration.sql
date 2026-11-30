ALTER TABLE "UserTerminalSettings"
  ADD COLUMN "autoAddPurchasedStocksToWatchlist" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "TerminalBusinessAccount"
  ADD COLUMN "autoAddPurchasedStocksToWatchlist" BOOLEAN NOT NULL DEFAULT true;
