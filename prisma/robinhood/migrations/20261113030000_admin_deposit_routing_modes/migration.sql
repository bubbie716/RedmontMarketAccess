CREATE TYPE "TerminalDepositInstructionRoutingMode" AS ENUM (
    'TSE_ROUTED',
    'RMA_PORTFOLIO',
    'RMA_FIRM_ONLY'
);

ALTER TABLE "TerminalDepositInstruction"
ADD COLUMN "routingMode" "TerminalDepositInstructionRoutingMode" NOT NULL DEFAULT 'TSE_ROUTED',
ADD COLUMN "createdByDiscordId" VARCHAR(22),
ADD COLUMN "reason" VARCHAR(300);

CREATE INDEX "TerminalDepositInstruction_routingMode_status_createdAt_idx"
ON "TerminalDepositInstruction"("routingMode", "status", "createdAt");

ALTER TABLE "TerminalDepositInstruction"
ALTER COLUMN "portfolioId" DROP NOT NULL;

ALTER TABLE "TerminalDepositInstruction"
DROP CONSTRAINT "TerminalDepositInstruction_portfolioId_fkey";
ALTER TABLE "TerminalDepositInstruction"
ADD CONSTRAINT "TerminalDepositInstruction_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TerminalTreasuryPosting"
ALTER COLUMN "portfolioId" DROP NOT NULL;

ALTER TABLE "TerminalTreasuryPosting"
DROP CONSTRAINT "TerminalTreasuryPosting_portfolioId_fkey";
ALTER TABLE "TerminalTreasuryPosting"
ADD CONSTRAINT "TerminalTreasuryPosting_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
