ALTER TABLE "User"
ADD COLUMN "minecraftUuid" TEXT,
ADD COLUMN "minecraftVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_minecraftUuid_key" ON "User"("minecraftUuid");

CREATE TYPE "MinecraftVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED');
CREATE TYPE "TerminalDepositInstructionStatus" AS ENUM ('PENDING', 'CREDITED', 'CANCELLED');
CREATE TYPE "TerminalWithdrawalRequestStatus" AS ENUM ('PENDING', 'PAID', 'REJECTED');
CREATE TYPE "TerminalTreasuryPostingSource" AS ENUM ('DEPOSIT', 'MINECRAFT_VERIFICATION');

CREATE TABLE "MinecraftVerificationChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "minecraftUsername" TEXT NOT NULL,
    "minecraftUuid" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "activeAmountCents" INTEGER,
    "status" "MinecraftVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "treasuryPostingId" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MinecraftVerificationChallenge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MinecraftVerificationChallenge_activeAmountCents_key"
ON "MinecraftVerificationChallenge"("activeAmountCents");
CREATE INDEX "MinecraftVerificationChallenge_userId_status_createdAt_idx"
ON "MinecraftVerificationChallenge"("userId", "status", "createdAt");
CREATE INDEX "MinecraftVerificationChallenge_minecraftUuid_amountCents_status_expiresAt_idx"
ON "MinecraftVerificationChallenge"("minecraftUuid", "amountCents", "status", "expiresAt");
ALTER TABLE "MinecraftVerificationChallenge"
ADD CONSTRAINT "MinecraftVerificationChallenge_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MinecraftVerificationChallenge"
ADD CONSTRAINT "MinecraftVerificationChallenge_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TerminalDepositInstruction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activeUserId" TEXT,
    "portfolioId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "TerminalDepositInstructionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creditedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TerminalDepositInstruction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalDepositInstruction_activeUserId_key"
ON "TerminalDepositInstruction"("activeUserId");
CREATE INDEX "TerminalDepositInstruction_userId_status_createdAt_idx"
ON "TerminalDepositInstruction"("userId", "status", "createdAt");
CREATE INDEX "TerminalDepositInstruction_portfolioId_status_idx"
ON "TerminalDepositInstruction"("portfolioId", "status");
ALTER TABLE "TerminalDepositInstruction"
ADD CONSTRAINT "TerminalDepositInstruction_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TerminalDepositInstruction"
ADD CONSTRAINT "TerminalDepositInstruction_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TerminalWithdrawalRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "minecraftUsername" TEXT NOT NULL,
    "status" "TerminalWithdrawalRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TerminalWithdrawalRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TerminalWithdrawalRequest_userId_status_createdAt_idx"
ON "TerminalWithdrawalRequest"("userId", "status", "createdAt");
CREATE INDEX "TerminalWithdrawalRequest_portfolioId_status_idx"
ON "TerminalWithdrawalRequest"("portfolioId", "status");
ALTER TABLE "TerminalWithdrawalRequest"
ADD CONSTRAINT "TerminalWithdrawalRequest_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TerminalWithdrawalRequest"
ADD CONSTRAINT "TerminalWithdrawalRequest_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TerminalTreasuryPosting" (
    "id" TEXT NOT NULL,
    "treasuryAccountId" BIGINT NOT NULL,
    "postingId" BIGINT NOT NULL,
    "transactionId" BIGINT NOT NULL,
    "userId" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "initiatorUuid" TEXT NOT NULL,
    "sourceType" "TerminalTreasuryPostingSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TerminalTreasuryPosting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalTreasuryPosting_treasuryAccountId_postingId_key"
ON "TerminalTreasuryPosting"("treasuryAccountId", "postingId");
CREATE UNIQUE INDEX "TerminalTreasuryPosting_sourceType_sourceId_key"
ON "TerminalTreasuryPosting"("sourceType", "sourceId");
CREATE INDEX "TerminalTreasuryPosting_userId_settledAt_idx"
ON "TerminalTreasuryPosting"("userId", "settledAt");
CREATE INDEX "TerminalTreasuryPosting_portfolioId_settledAt_idx"
ON "TerminalTreasuryPosting"("portfolioId", "settledAt");
ALTER TABLE "TerminalTreasuryPosting"
ADD CONSTRAINT "TerminalTreasuryPosting_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TerminalTreasuryPosting"
ADD CONSTRAINT "TerminalTreasuryPosting_portfolioId_fkey"
FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TerminalTreasuryPollingCursor" (
    "treasuryAccountId" BIGINT NOT NULL,
    "cursor" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TerminalTreasuryPollingCursor_pkey" PRIMARY KEY ("treasuryAccountId")
);
