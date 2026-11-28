import { createFileRoute } from "@tanstack/react-router";
import { Building2, UserRound } from "lucide-react";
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
    <div className="mx-auto w-full max-w-2xl space-y-7 py-8 sm:py-12">
      <header className="space-y-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
          Account settings
        </p>
        <h1 className="text-[26px] font-medium tracking-tight sm:text-[30px]">Settings</h1>
        <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--terminal-muted)]">
          <AccountIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{accountName}</span>
          <span aria-hidden>·</span>
          <span>{accountType}</span>
        </p>
      </header>

      <section className="rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 sm:p-6">
        <label htmlFor="meridian-bank-account-number" className="block space-y-2">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            Meridian Bank Account Number
          </span>
          <input
            id="meridian-bank-account-number"
            type="text"
            value="Coming soon"
            disabled
            readOnly
            className="min-h-11 w-full cursor-not-allowed rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface-2)] px-3 text-[13px] text-[var(--terminal-muted)] opacity-70 outline-none"
          />
        </label>
      </section>
    </div>
  );
}
