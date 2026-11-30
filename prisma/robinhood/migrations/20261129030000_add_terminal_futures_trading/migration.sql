ALTER TYPE "TerminalInstrumentKind" ADD VALUE 'FUTURES';

ALTER TABLE "TerminalPosition"
  ADD COLUMN "contractSize" DECIMAL(28,8),
  ADD COLUMN "reservedMargin" DECIMAL(18,2) NOT NULL DEFAULT 0;

ALTER TABLE "TerminalOrder"
  ADD COLUMN "futuresId" TEXT,
  ADD COLUMN "contractSize" DECIMAL(28,8);

ALTER TABLE "TerminalOrderFill"
  ADD COLUMN "futuresMarginAdded" DECIMAL(18,2) NOT NULL DEFAULT 0;
