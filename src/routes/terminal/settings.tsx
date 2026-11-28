import { createFileRoute } from "@tanstack/react-router";
import { Clock3 } from "lucide-react";
import { fetchTerminalCurrentAccountSettingsFn } from "@/lib/terminal/business-account.functions";

export const Route = createFileRoute("/terminal/settings")({
  loader: () => fetchTerminalCurrentAccountSettingsFn(),
  head: () => ({ meta: [{ title: "Account settings — Redmont Market Access" }] }),
  component: TerminalAccountSettingsPage,
});

function TerminalAccountSettingsPage() {
  const { accountType } = Route.useLoaderData();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 py-8 sm:py-12">
      <header className="space-y-2">
        <h1 className="text-[28px] font-medium tracking-tight sm:text-[32px]">Settings</h1>
        <p className="text-[14px] text-[var(--terminal-muted)] sm:text-[15px]">
          Manage settings for the account you’re currently using.
        </p>
      </header>

      <section className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 shadow-sm sm:rounded-2xl sm:p-7">
        <div className="max-w-2xl">
          <div className="flex items-start gap-3.5">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-[var(--terminal-surface-2)] text-[var(--terminal-muted)]">
              <img
                src="/meridian-bank-mark.png"
                alt=""
                aria-hidden="true"
                width={64}
                height={64}
                loading="eager"
                decoding="sync"
                fetchPriority="high"
                className="size-16 object-contain"
              />
            </span>
            <div className="min-w-0 sm:relative sm:h-16 sm:flex-1">
              <h2 className="text-[18px] font-medium leading-6 tracking-tight sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 sm:text-[20px]">
                Meridian Bank Account Number
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--terminal-muted)] sm:absolute sm:bottom-0 sm:left-0 sm:mt-0 sm:text-[14px] sm:leading-[18px]">
                A unique account number for this {accountType.toLowerCase()} account.
              </p>
            </div>
          </div>

          <div className="mt-6 flex min-h-[58px] items-center gap-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-4 py-3 text-[15px] font-medium text-[var(--terminal-muted)] sm:mt-7">
            <Clock3 className="size-5 shrink-0" aria-hidden />
            <span>
              Coming soon
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
