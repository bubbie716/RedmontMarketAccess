ALTER TABLE "TerminalPosition"
ADD COLUMN "instrumentKind" "TerminalInstrumentKind" NOT NULL DEFAULT 'STOCK';

DROP INDEX "TerminalPosition_portfolioId_symbol_key";

CREATE UNIQUE INDEX "TerminalPosition_portfolioId_symbol_instrumentKind_key"
ON "TerminalPosition"("portfolioId", "symbol", "instrumentKind");
