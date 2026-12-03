import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { fetchCurrentDiscordGuildMembership } from "@/lib/auth/discord-membership.functions";
import { DiscordIcon } from "@/components/auth/auth-gate";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const RMA_DISCORD_INVITE = "https://discord.gg/8pbcwDqbt4";
const STORAGE_PREFIX = "rma-discord-invite-prompt:v1";
const INITIAL_DELAY_MS = 5_000;
const SNOOZE_MS = 24 * 60 * 60 * 1_000;

type PromptPreference = {
  dontAskAgain?: boolean;
  snoozeUntil?: number;
};

function readPreference(key: string): PromptPreference {
  try {
    const value = window.localStorage.getItem(key);
    if (!value) return {};
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return {};
    const preference = parsed as PromptPreference;
    return {
      dontAskAgain: preference.dontAskAgain === true,
      snoozeUntil:
        typeof preference.snoozeUntil === "number" && Number.isFinite(preference.snoozeUntil)
          ? preference.snoozeUntil
          : undefined,
    };
  } catch {
    return {};
  }
}

function writePreference(key: string, preference: PromptPreference) {
  try {
    window.localStorage.setItem(key, JSON.stringify(preference));
  } catch {
    // The prompt remains usable when browser storage is unavailable.
  }
}

export function DiscordInvitePrompt({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [membership, setMembership] = useState<"checking" | "member" | "not_member" | "unknown">(
    "checking",
  );
  const [scheduleVersion, setScheduleVersion] = useState(0);
  const [memoryPreference, setMemoryPreference] = useState<PromptPreference>({});
  const storageKey = `${STORAGE_PREFIX}:${userId}`;

  useEffect(() => {
    let active = true;
    void fetchCurrentDiscordGuildMembership()
      .then((nextMembership) => {
        if (active) setMembership(nextMembership);
      })
      .catch(() => {
        if (active) setMembership("unknown");
      });

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (membership !== "not_member") return;

    const savedPreference = readPreference(storageKey);
    const preference = { ...savedPreference, ...memoryPreference };
    if (preference.dontAskAgain) return;

    const waitForSnooze = Math.max(0, (preference.snoozeUntil ?? 0) - Date.now());
    const delay = Math.max(INITIAL_DELAY_MS, waitForSnooze);
    let observer: MutationObserver | undefined;

    const tryOpen = () => {
      const anotherDialogIsOpen = document.querySelector('[role="dialog"][data-state="open"]');
      if (anotherDialogIsOpen) return false;
      setOpen(true);
      observer?.disconnect();
      return true;
    };

    const waitForOtherDialogs = () => {
      if (tryOpen()) return;
      observer = new MutationObserver(() => {
        tryOpen();
      });
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ["data-state"],
        childList: true,
        subtree: true,
      });
    };

    const timer = window.setTimeout(waitForOtherDialogs, delay);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [memoryPreference, membership, scheduleVersion, storageKey]);

  function snoozeForOneDay() {
    const preference = { snoozeUntil: Date.now() + SNOOZE_MS };
    writePreference(storageKey, preference);
    setMemoryPreference(preference);
    setOpen(false);
    setScheduleVersion((version) => version + 1);
  }

  function stopAsking() {
    const preference = { dontAskAgain: true };
    writePreference(storageKey, preference);
    setMemoryPreference(preference);
    setOpen(false);
  }

  function joinDiscord() {
    stopAsking();
    window.open(RMA_DISCORD_INVITE, "_blank", "noopener,noreferrer");
  }

  return (
    <Dialog
      open={open}
      modal
      onOpenChange={(nextOpen) => {
        if (!nextOpen && open) snoozeForOneDay();
        else setOpen(nextOpen);
      }}
    >
      <DialogContent className="max-w-md gap-6 rounded-2xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-7 text-[var(--terminal-text)] shadow-2xl sm:rounded-2xl sm:p-8">
        <DialogHeader className="gap-4 pr-7 text-left">
          <div className="flex size-12 items-center justify-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface-2)]">
            <DiscordIcon className="size-6 text-[#5865F2]" />
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--terminal-green)]">
              RMA Community
            </p>
            <DialogTitle className="text-xl font-semibold tracking-tight sm:text-2xl">
              Join the RMA Discord?
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-[var(--terminal-muted)]">
              Get account support and service updates in our official Discord.
            </DialogDescription>
          </div>
        </DialogHeader>
        <div className="grid gap-2.5">
          <button
            type="button"
            onClick={joinDiscord}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--terminal-green-fill)] px-5 text-sm font-semibold text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green-fill)] focus-visible:ring-offset-2"
          >
            Join Discord
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={stopAsking}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--terminal-border)] px-2 text-xs font-medium text-[var(--terminal-text)] transition-colors hover:bg-[var(--terminal-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green-fill)] focus-visible:ring-offset-2 sm:px-3 sm:text-sm"
            >
              Don't ask again
            </button>
            <button
              type="button"
              onClick={snoozeForOneDay}
              className="inline-flex min-h-11 items-center justify-center rounded-full px-2 text-xs font-medium text-[var(--terminal-muted)] transition-colors hover:bg-[var(--terminal-surface-2)] hover:text-[var(--terminal-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green-fill)] focus-visible:ring-offset-2 sm:px-3 sm:text-sm"
            >
              Maybe later
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
