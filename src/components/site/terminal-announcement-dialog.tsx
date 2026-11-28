import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DiscordAnnouncementContent } from "@/components/site/discord-announcement-content";
import {
  acknowledgeTerminalAnnouncementFn,
  fetchPendingTerminalAnnouncementFn,
} from "@/lib/terminal/announcement.functions";
import type { PendingTerminalAnnouncement } from "@/server/terminal-announcement.service";

export function TerminalAnnouncementDialog() {
  const [announcement, setAnnouncement] = useState<PendingTerminalAnnouncement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnnouncement = useCallback(async () => {
    try {
      const pending = await fetchPendingTerminalAnnouncementFn();
      setAnnouncement(pending);
      setError(null);
    } catch {
      // Keep the current view during a brief network failure; the next poll can retry.
    }
  }, []);

  useEffect(() => {
    void loadAnnouncement();
    const intervalId = window.setInterval(() => void loadAnnouncement(), 45_000);
    const handleFocus = () => void loadAnnouncement();
    window.addEventListener("focus", handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadAnnouncement]);

  async function acknowledge() {
    if (saving) return;
    if (!announcement) {
      await loadAnnouncement();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await acknowledgeTerminalAnnouncementFn({ data: { announcementId: announcement.id } });
      setAnnouncement(null);
      await loadAnnouncement();
    } catch {
      setError("We couldn’t save your acknowledgement. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(announcement)} modal onOpenChange={() => undefined}>
      <DialogContent
        hideCloseButton
        aria-describedby="terminal-announcement-description"
        className="z-[130] grid h-[min(82dvh,48rem)] max-h-[calc(100dvh-1rem)] max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-0 text-[var(--terminal-text)] sm:rounded-2xl"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b border-[var(--terminal-border)] px-5 py-4 text-left sm:px-7">
          <DialogTitle className="text-xl font-medium tracking-tight sm:text-2xl">
            New announcement
          </DialogTitle>
          <DialogDescription
            id="terminal-announcement-description"
            className="text-[var(--terminal-muted)]"
          >
            Please read this update from Redmont Market Access.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8">
          {announcement ? <DiscordAnnouncementContent text={announcement.text} /> : null}
        </div>

        <div className="shrink-0 border-t border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-5 py-4 sm:px-7">
          {error && announcement ? (
            <p role="alert" className="mb-3 text-sm text-[var(--terminal-red)]">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={acknowledge}
              disabled={saving}
              className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-full bg-[var(--terminal-green)] px-7 text-sm font-semibold text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving…" : "OK"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
