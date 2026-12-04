ALTER TABLE "TerminalWatchlistItem"
  ADD COLUMN "instrumentKind" "TerminalInstrumentKind" NOT NULL DEFAULT 'STOCK';

DROP INDEX "TerminalWatchlistItem_watchlistId_symbol_key";

CREATE UNIQUE INDEX "TerminalWatchlistItem_watchlistId_symbol_instrumentKind_key"
  ON "TerminalWatchlistItem"("watchlistId", "symbol", "instrumentKind");
