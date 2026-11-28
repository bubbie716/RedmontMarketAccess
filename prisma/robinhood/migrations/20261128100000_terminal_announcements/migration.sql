CREATE TYPE "TerminalAnnouncementStatus" AS ENUM (
    'DRAFT',
    'SENDING',
    'PUBLISHED',
    'CANCELLED',
    'FAILED'
);

CREATE TABLE "TerminalAnnouncement" (
    "id" TEXT NOT NULL,
    "text" VARCHAR(1800) NOT NULL,
    "createdByDiscordId" VARCHAR(22) NOT NULL,
    "discordChannelId" VARCHAR(22) NOT NULL,
    "discordMessageId" VARCHAR(22),
    "previewInteractionId" VARCHAR(22) NOT NULL,
    "status" "TerminalAnnouncementStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TerminalAnnouncementAcknowledgement" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalAnnouncementAcknowledgement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TerminalAnnouncement_previewInteractionId_key"
ON "TerminalAnnouncement"("previewInteractionId");

CREATE INDEX "TerminalAnnouncement_status_publishedAt_createdAt_idx"
ON "TerminalAnnouncement"("status", "publishedAt", "createdAt");

CREATE INDEX "TerminalAnnouncement_createdByDiscordId_createdAt_idx"
ON "TerminalAnnouncement"("createdByDiscordId", "createdAt");

CREATE UNIQUE INDEX "TerminalAnnouncementAcknowledgement_announcementId_userId_key"
ON "TerminalAnnouncementAcknowledgement"("announcementId", "userId");

CREATE INDEX "TerminalAnnouncementAcknowledgement_userId_acknowledgedAt_idx"
ON "TerminalAnnouncementAcknowledgement"("userId", "acknowledgedAt");

ALTER TABLE "TerminalAnnouncementAcknowledgement"
ADD CONSTRAINT "TerminalAnnouncementAcknowledgement_announcementId_fkey"
FOREIGN KEY ("announcementId") REFERENCES "TerminalAnnouncement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TerminalAnnouncementAcknowledgement"
ADD CONSTRAINT "TerminalAnnouncementAcknowledgement_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
