import { createFileRoute } from "@tanstack/react-router";
import { Building2, Clock3, Hash, UserRound } from "lucide-react";
import { fetchTerminalCurrentAccountSettingsFn } from "@/lib/terminal/business-account.functions";

export const Route = createFileRoute("/terminal/settings")({
  loader: () => fetchTerminalCurrentAccountSettingsFn(),
  head: () => ({ meta: [{ title: "Account settings — Redmont Market Access" }] }),
  component: TerminalAccountSettingsPage,
});

function TerminalAccountSettingsPage() {
  const { accountName, accountType } = Route.useLoaderData();
  const AccountIcon = accountType === "Business" ? Building2 : UserRound;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 py-8 sm:py-12">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-[28px] font-medium tracking-tight sm:text-[32px]">Settings</h1>
          <p className="text-[14px] text-[var(--terminal-muted)] sm:text-[15px]">
            Manage settings for the account you’re currently using.
          </p>
        </div>
        <div className="inline-flex max-w-full items-center gap-3 self-start rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3.5 py-2.5 sm:self-auto">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[var(--terminal-green)]/10 text-[var(--terminal-green)]">
            <AccountIcon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium text-[var(--terminal-text)]">
              {accountName}
            </span>
            <span className="block text-[12px] text-[var(--terminal-muted)]">
              {accountType} account
            </span>
          </span>
        </div>
      </header>

      <section className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 shadow-sm sm:rounded-2xl sm:p-7">
        <div className="max-w-2xl">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--terminal-surface-2)] text-[var(--terminal-muted)]">
              <Hash className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="text-[18px] font-medium tracking-tight sm:text-[20px]">
                Meridian Bank Account Number
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--terminal-muted)] sm:text-[14px]">
                A unique account number for this {accountType.toLowerCase()} account.
              </p>
            </div>
          </div>

          <div className="mt-6 flex min-h-[58px] items-center gap-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-4 py-3 sm:mt-7">
            <input
              id="meridian-bank-account-number"
              type="text"
              value=""
              placeholder="Coming soon"
              disabled
              readOnly
              aria-label="Meridian Bank Account Number"
              aria-describedby="meridian-bank-account-number-status"
              className="min-w-0 flex-1 cursor-not-allowed bg-transparent text-[14px] text-[var(--terminal-muted)] outline-none placeholder:text-[var(--terminal-muted)] disabled:opacity-75"
            />
            <span
              id="meridian-bank-account-number-status"
              className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[var(--terminal-muted)]"
            >
              <Clock3 className="size-3.5" aria-hidden />
              Coming soon
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
