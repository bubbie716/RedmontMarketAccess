import { prisma } from "@/server/db";

export type PendingTerminalAnnouncement = {
  id: string;
  text: string;
};

export async function getPendingTerminalAnnouncement(
  userId: string,
): Promise<PendingTerminalAnnouncement | null> {
  return prisma.terminalAnnouncement.findFirst({
    where: {
      status: "PUBLISHED",
      acknowledgements: { none: { userId } },
    },
    orderBy: [{ publishedAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, text: true },
  });
}

export async function acknowledgeTerminalAnnouncement(
  userId: string,
  announcementId: string,
): Promise<boolean> {
  const announcement = await prisma.terminalAnnouncement.findFirst({
    where: { id: announcementId, status: "PUBLISHED" },
    select: { id: true },
  });
  if (!announcement) return false;

  await prisma.terminalAnnouncementAcknowledgement.createMany({
    data: [{ userId, announcementId }],
    skipDuplicates: true,
  });
  return true;
}
