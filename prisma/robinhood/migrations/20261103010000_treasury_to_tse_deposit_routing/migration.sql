ALTER TYPE "TerminalDepositInstructionStatus" ADD VALUE 'ROUTING' AFTER 'PENDING';

CREATE TYPE "TerminalDepositTransferStatus" AS ENUM (
  'PENDING_BUSINESS_TRANSFER',
  'BUSINESS_TRANSFER_IN_FLIGHT',
  'PENDING_PERSONAL_TRANSFER',
  'PERSONAL_TRANSFER_IN_FLIGHT',
  'PENDING_TSE_CONFIRMATION',
  'RECONCILIATION',
  'FAILED',
  'CREDITED'
);

CREATE TABLE "TerminalDepositTransfer" (
  "id" TEXT NOT NULL,
  "treasuryAccountId" BIGINT NOT NULL,
  "postingId" BIGINT NOT NULL,
  "transactionId" BIGINT NOT NULL,
  "userId" TEXT NOT NULL,
  "portfolioId" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "initiatorUuid" TEXT NOT NULL,
  "sourceType" "TerminalTreasuryPostingSource" NOT NULL,
  "sourceId" TEXT NOT NULL,
  "minecraftUsername" TEXT NOT NULL,
  "settledAt" TIMESTAMP(3) NOT NULL,
  "status" "TerminalDepositTransferStatus" NOT NULL DEFAULT 'PENDING_BUSINESS_TRANSFER',
  "businessAttemptedAt" TIMESTAMP(3),
  "businessTransferTxnId" BIGINT,
  "businessTransferredAt" TIMESTAMP(3),
  "personalAttemptedAt" TIMESTAMP(3),
  "personalTransferTxnId" BIGINT,
  "personalTransferredAt" TIMESTAMP(3),
  "tseAccountId" TEXT,
  "tseBalanceBefore" DECIMAL(18,2),
  "tseBalanceAfter" DECIMAL(18,2),
  "lastTseCheckedAt" TIMESTAMP(3),
  "failureCode" TEXT,
  "creditedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TerminalDepositTransfer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalDepositTransfer_treasuryAccountId_postingId_key"
ON "TerminalDepositTransfer"("treasuryAccountId", "postingId");
CREATE UNIQUE INDEX "TerminalDepositTransfer_sourceType_sourceId_key"
ON "TerminalDepositTransfer"("sourceType", "sourceId");
CREATE INDEX "TerminalDepositTransfer_status_updatedAt_idx"
ON "TerminalDepositTransfer"("status", "updatedAt");
CREATE INDEX "TerminalDepositTransfer_userId_createdAt_idx"
ON "TerminalDepositTransfer"("userId", "createdAt");
CREATE INDEX "TerminalDepositTransfer_portfolioId_createdAt_idx"
ON "TerminalDepositTransfer"("portfolioId", "createdAt");

ALTER TABLE "TerminalDepositTransfer"
ADD CONSTRAINT "TerminalDepositTransfer_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TerminalDepositTransfer"
ADD CONSTRAINT "TerminalDepositTransfer_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TerminalTreasuryPollingCursor"
ADD COLUMN "transferLockToken" TEXT,
ADD COLUMN "transferLockUntil" TIMESTAMP(3);
