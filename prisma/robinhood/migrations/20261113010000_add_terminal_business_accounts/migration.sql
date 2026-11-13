ALTER TYPE "TerminalPortfolioOwnerType" ADD VALUE 'BUSINESS';

CREATE TABLE "TerminalBusinessAccount" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalBusinessAccount_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TerminalBusinessAccount_ownerUserId_createdAt_idx"
ON "TerminalBusinessAccount"("ownerUserId", "createdAt");

ALTER TABLE "TerminalBusinessAccount"
ADD CONSTRAINT "TerminalBusinessAccount_ownerUserId_fkey"
FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TerminalPortfolio"
ADD COLUMN "businessAccountId" TEXT;

CREATE INDEX "TerminalPortfolio_businessAccountId_status_idx"
ON "TerminalPortfolio"("businessAccountId", "status");

ALTER TABLE "TerminalPortfolio"
ADD CONSTRAINT "TerminalPortfolio_businessAccountId_fkey"
FOREIGN KEY ("businessAccountId") REFERENCES "TerminalBusinessAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserTerminalSettings"
ADD COLUMN "activeBusinessAccountId" TEXT;

CREATE INDEX "UserTerminalSettings_activeBusinessAccountId_idx"
ON "UserTerminalSettings"("activeBusinessAccountId");

ALTER TABLE "UserTerminalSettings"
ADD CONSTRAINT "UserTerminalSettings_activeBusinessAccountId_fkey"
FOREIGN KEY ("activeBusinessAccountId") REFERENCES "TerminalBusinessAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
