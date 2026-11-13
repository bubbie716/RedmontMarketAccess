CREATE TYPE "TerminalBusinessType" AS ENUM (
    'LLC',
    'CORPORATION',
    'SOLE_PROPRIETORSHIP'
);

ALTER TABLE "TerminalBusinessAccount"
ADD COLUMN "businessType" "TerminalBusinessType",
ADD COLUMN "companyDocketUrl" TEXT,
ADD COLUMN "authorizationConfirmedAt" TIMESTAMP(3);
