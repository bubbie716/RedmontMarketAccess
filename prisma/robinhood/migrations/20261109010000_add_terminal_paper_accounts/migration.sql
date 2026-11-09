CREATE TABLE "TerminalPaperAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalPaperAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalPaperAccount_userId_key" ON "TerminalPaperAccount"("userId");
CREATE INDEX "TerminalPaperAccount_updatedAt_idx" ON "TerminalPaperAccount"("updatedAt");

ALTER TABLE "TerminalPaperAccount"
ADD CONSTRAINT "TerminalPaperAccount_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
