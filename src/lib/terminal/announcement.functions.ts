import { createServerFn } from "@tanstack/react-start";

export const fetchPendingTerminalAnnouncementFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const { requireAuth } = await import("@/server/auth.service");
    const user = await requireAuth();
    const { getPendingTerminalAnnouncement } =
      await import("@/server/terminal-announcement.service");
    return getPendingTerminalAnnouncement(user.id);
  },
);

export const acknowledgeTerminalAnnouncementFn = createServerFn({ method: "POST" })
  .validator((input: { announcementId: string }) => input)
  .handler(async ({ data }) => {
    const announcementId = data.announcementId.trim();
    if (!announcementId || announcementId.length > 40) {
      throw new Error("Choose a valid announcement.");
    }
    const { requireAuth } = await import("@/server/auth.service");
    const user = await requireAuth();
    const { acknowledgeTerminalAnnouncement } =
      await import("@/server/terminal-announcement.service");
    return { acknowledged: await acknowledgeTerminalAnnouncement(user.id, announcementId) };
  });
