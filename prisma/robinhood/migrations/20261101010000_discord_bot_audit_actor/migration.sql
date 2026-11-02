ALTER TABLE "AuditLog"
ALTER COLUMN "actorUserId" DROP NOT NULL;

ALTER TABLE "AuditLog"
ADD COLUMN "actorDiscordId" TEXT;

CREATE INDEX "AuditLog_actorDiscordId_idx"
ON "AuditLog"("actorDiscordId");
