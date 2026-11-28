import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TermsDocumentContent } from "@/components/site/terms-document-content";
import { logoutUser } from "@/lib/auth/auth.functions";
import { invalidateRootSessionCache } from "@/lib/auth/root-session-cache";
import { acceptTermsAndPrivacyNoticeFn } from "@/lib/legal/terms-acceptance.functions";
import { TERMS_DOCUMENT_VERSION_LABEL } from "@/lib/legal/terms-document";

const RMA_DISCORD_INVITE = "https://discord.gg/8pbcwDqbt4";

export function TermsAcceptanceDialog({ updatedTerms }: { updatedTerms: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function acceptTerms() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await acceptTermsAndPrivacyNoticeFn();
      invalidateRootSessionCache();
      await router.invalidate();
      await router.navigate({ to: "/terminal" });
    } catch {
      setError("We couldn’t save your acceptance. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      await logoutUser();
      invalidateRootSessionCache();
      window.location.assign("/");
    } catch {
      setError("We couldn’t sign you out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <Dialog open modal onOpenChange={() => undefined}>
      <DialogContent
        hideCloseButton
        aria-describedby="terms-acceptance-description"
        className="z-[130] grid h-[min(92dvh,58rem)] max-h-[calc(100dvh-1rem)] max-w-5xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-0 text-[var(--terminal-text)] sm:rounded-2xl"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b border-[var(--terminal-border)] px-5 py-4 text-left sm:px-7">
          <DialogTitle className="text-xl font-medium tracking-tight sm:text-2xl">
            Review and accept the Terms of Service and Privacy Notice
          </DialogTitle>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <DialogDescription id="terms-acceptance-description" className="text-[var(--terminal-muted)]">
              {updatedTerms
                ? "Please review the updated terms before continuing to Redmont Market Access."
                : "Please review this agreement before continuing to Redmont Market Access."}
            </DialogDescription>
            <span className="shrink-0 rounded-full border border-[var(--terminal-border)] px-2.5 py-1 font-mono text-[11px] text-[var(--terminal-muted)]">
              Document version {TERMS_DOCUMENT_VERSION_LABEL}
            </span>
          </div>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8">
          <TermsDocumentContent />
        </div>

        <div className="shrink-0 border-t border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-5 py-4 sm:px-7">
          <div className="space-y-2 text-[13px] leading-5 text-[var(--terminal-muted)]">
            <p>
              By clicking <strong className="font-semibold text-[var(--terminal-text)]">Accept</strong>, you confirm
              that you have read the Terms of Service and Privacy Notice thoroughly, understand them, and agree to them.
            </p>
            {updatedTerms ? (
              <p>
                If you wish to not accept these updated terms, please open a support ticket in the{" "}
                <a
                  href={RMA_DISCORD_INVITE}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--terminal-green)] underline underline-offset-4 hover:opacity-75"
                >
                  Discord
                </a>{" "}
                and request the closure of your account.
              </p>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="mt-3 text-sm text-[var(--terminal-red)]">
              {error}
            </p>
          ) : null}

          <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={signOut}
              disabled={saving || signingOut}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--terminal-border)] px-6 text-sm font-medium text-[var(--terminal-text)] transition-colors hover:bg-[var(--terminal-surface-2)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
            <button
              type="button"
              onClick={acceptTerms}
              disabled={saving || signingOut}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--terminal-green)] px-7 text-sm font-semibold text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving…" : "Accept"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
