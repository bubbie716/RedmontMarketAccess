ALTER TABLE "UserTerminalSettings"
ADD COLUMN "defaultDepositPortfolioId" TEXT;

CREATE UNIQUE INDEX "UserTerminalSettings_defaultDepositPortfolioId_key"
ON "UserTerminalSettings"("defaultDepositPortfolioId");

ALTER TABLE "UserTerminalSettings"
ADD CONSTRAINT "UserTerminalSettings_defaultDepositPortfolioId_fkey"
FOREIGN KEY ("defaultDepositPortfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TerminalBusinessAccount"
ADD COLUMN "defaultDepositPortfolioId" TEXT;

CREATE UNIQUE INDEX "TerminalBusinessAccount_defaultDepositPortfolioId_key"
ON "TerminalBusinessAccount"("defaultDepositPortfolioId");

ALTER TABLE "TerminalBusinessAccount"
ADD CONSTRAINT "TerminalBusinessAccount_defaultDepositPortfolioId_fkey"
FOREIGN KEY ("defaultDepositPortfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
