ALTER TABLE "TerminalWatchlist"
  ADD COLUMN "businessAccountId" TEXT,
  ADD COLUMN "accountScopeKey" TEXT NOT NULL DEFAULT 'personal';

DROP INDEX "TerminalWatchlist_userId_name_key";
DROP INDEX "TerminalWatchlist_userId_isDefault_idx";

CREATE UNIQUE INDEX "TerminalWatchlist_userId_accountScopeKey_name_key"
  ON "TerminalWatchlist"("userId", "accountScopeKey", "name");
CREATE INDEX "TerminalWatchlist_userId_accountScopeKey_isDefault_idx"
  ON "TerminalWatchlist"("userId", "accountScopeKey", "isDefault");
CREATE INDEX "TerminalWatchlist_businessAccountId_idx"
  ON "TerminalWatchlist"("businessAccountId");

ALTER TABLE "TerminalWatchlist"
  ADD CONSTRAINT "TerminalWatchlist_businessAccountId_fkey"
  FOREIGN KEY ("businessAccountId") REFERENCES "TerminalBusinessAccount"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
