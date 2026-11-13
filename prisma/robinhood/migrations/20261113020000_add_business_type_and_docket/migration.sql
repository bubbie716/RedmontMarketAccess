CREATE TYPE "TerminalBusinessType" AS ENUM (
    'LLC',
    'CORPORATION',
    'SOLE_PROPRIETORSHIP',
    'GOVERNMENT'
);

ALTER TABLE "TerminalBusinessAccount"
ADD COLUMN "businessType" "TerminalBusinessType",
ADD COLUMN "companyDocketUrl" TEXT;
