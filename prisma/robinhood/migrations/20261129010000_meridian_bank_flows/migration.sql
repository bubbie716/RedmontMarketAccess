CREATE TYPE "TerminalWithdrawalDestination" AS ENUM ('PLAYER', 'MERIDIAN');
CREATE TYPE "TerminalWithdrawalPayoutRoute" AS ENUM ('TREASURY', 'MERIDIAN');
CREATE TYPE "TerminalWithdrawalPayoutStage" AS ENUM (
  'READY',
  'TREASURY_PLAYER_IN_FLIGHT',
  'MERIDIAN_PLAYER_IN_FLIGHT',
  'MERIDIAN_BANK_IN_FLIGHT',
  'TREASURY_CUSTODIAN_IN_FLIGHT',
  'PERSONAL_TREASURY_FIRM_IN_FLIGHT',
  'WAITING_PERSONAL_MERIDIAN_TRANSACTION',
  'PERSONAL_MERIDIAN_TRANSFER_IN_FLIGHT',
  'WAITING_BUSINESS_MERIDIAN_TRANSACTION',
  'BUSINESS_MERIDIAN_TRANSFER_IN_FLIGHT',
  'RECONCILIATION',
  'COMPLETED'
);
CREATE TYPE "TerminalMeridianDepositStatus" AS ENUM (
  'UNMATCHED',
  'PENDING_MERIDIAN_WITHDRAWAL',
  'MERIDIAN_WITHDRAWAL_IN_FLIGHT',
  'PENDING_TREASURY_TRANSFER',
  'TREASURY_TRANSFER_IN_FLIGHT',
  'PENDING_TSE_CONFIRMATION',
  'RECONCILIATION',
  'FAILED',
  'CREDITED'
);
CREATE TYPE "TerminalMeridianDepositAccountType" AS ENUM ('PERSONAL', 'BUSINESS');

ALTER TABLE "TerminalBusinessAccount"
  ADD COLUMN "meridianAccountNumberEncrypted" TEXT,
  ADD COLUMN "meridianAccountNumberLast4" VARCHAR(4),
  ADD COLUMN "meridianRecipientName" TEXT;

ALTER TABLE "UserTerminalSettings"
  ADD COLUMN "meridianAccountNumberEncrypted" TEXT,
  ADD COLUMN "meridianAccountNumberLast4" VARCHAR(4),
  ADD COLUMN "meridianRecipientName" TEXT;

ALTER TABLE "TerminalWithdrawalRequest"
  ADD COLUMN "destination" "TerminalWithdrawalDestination" NOT NULL DEFAULT 'PLAYER',
  ADD COLUMN "meridianAccountNumberEncrypted" TEXT,
  ADD COLUMN "meridianAccountNumberLast4" VARCHAR(4),
  ADD COLUMN "meridianRecipientName" TEXT,
  ADD COLUMN "payoutRoute" "TerminalWithdrawalPayoutRoute",
  ADD COLUMN "payoutStage" "TerminalWithdrawalPayoutStage" NOT NULL DEFAULT 'READY',
  ADD COLUMN "payoutInitiatedByDiscordId" TEXT,
  ADD COLUMN "payoutGuildId" TEXT,
  ADD COLUMN "payoutChannelId" TEXT,
  ADD COLUMN "payoutMessageId" TEXT,
  ADD COLUMN "payoutInteractionId" TEXT,
  ADD COLUMN "payoutReason" TEXT,
  ADD COLUMN "payoutFailureCode" TEXT,
  ADD COLUMN "payoutInitiatedAt" TIMESTAMP(3),
  ADD COLUMN "rmaTreasuryTransactionId" BIGINT,
  ADD COLUMN "personalTreasuryTransactionId" BIGINT,
  ADD COLUMN "personalMeridianTransactionId" TEXT,
  ADD COLUMN "personalMeridianTransferTransactionId" TEXT,
  ADD COLUMN "businessMeridianIncomingTransactionId" TEXT,
  ADD COLUMN "businessMeridianTransferTransactionId" TEXT;

CREATE UNIQUE INDEX "TerminalWithdrawalRequest_personalMeridianTransactionId_key"
  ON "TerminalWithdrawalRequest"("personalMeridianTransactionId");
CREATE UNIQUE INDEX "TerminalWithdrawalRequest_businessMeridianIncomingTransactionId_key"
  ON "TerminalWithdrawalRequest"("businessMeridianIncomingTransactionId");
CREATE INDEX "TerminalWithdrawalRequest_status_payoutStage_updatedAt_idx"
  ON "TerminalWithdrawalRequest"("status", "payoutStage", "updatedAt");

CREATE TABLE "TerminalMeridianDeposit" (
  "id" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "bankAccountId" INTEGER NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "senderAccountLast4" VARCHAR(4),
  "senderName" TEXT,
  "userId" TEXT,
  "portfolioId" TEXT,
  "accountType" "TerminalMeridianDepositAccountType",
  "minecraftUsername" TEXT,
  "meridianWithdrawalId" TEXT,
  "meridianIdempotencyKey" TEXT,
  "treasuryTransferTransactionId" BIGINT,
  "treasuryTransferSettledAt" TIMESTAMP(3),
  "tseAccountId" TEXT,
  "tseBalanceBefore" DECIMAL(18,2),
  "tseBalanceAfter" DECIMAL(18,2),
  "lastTseCheckedAt" TIMESTAMP(3),
  "status" "TerminalMeridianDepositStatus" NOT NULL DEFAULT 'UNMATCHED',
  "failureCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "creditedAt" TIMESTAMP(3),
  CONSTRAINT "TerminalMeridianDeposit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalMeridianDeposit_transactionId_key"
  ON "TerminalMeridianDeposit"("transactionId");
CREATE INDEX "TerminalMeridianDeposit_status_updatedAt_idx"
  ON "TerminalMeridianDeposit"("status", "updatedAt");
CREATE INDEX "TerminalMeridianDeposit_userId_createdAt_idx"
  ON "TerminalMeridianDeposit"("userId", "createdAt");
CREATE INDEX "TerminalMeridianDeposit_portfolioId_createdAt_idx"
  ON "TerminalMeridianDeposit"("portfolioId", "createdAt");
CREATE INDEX "TerminalMeridianDeposit_bankAccountId_createdAt_idx"
  ON "TerminalMeridianDeposit"("bankAccountId", "createdAt");

ALTER TABLE "TerminalMeridianDeposit"
  ADD CONSTRAINT "TerminalMeridianDeposit_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TerminalMeridianDeposit"
  ADD CONSTRAINT "TerminalMeridianDeposit_portfolioId_fkey"
  FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TerminalMeridianPollState" (
  "id" TEXT NOT NULL,
  "lockToken" TEXT,
  "lockedUntil" TIMESTAMP(3),
  "lastPolledAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TerminalMeridianPollState_pkey" PRIMARY KEY ("id")
);
