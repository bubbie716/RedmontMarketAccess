import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Clock3 } from "lucide-react";
import {
  fetchTerminalCurrentAccountSettingsFn,
  setTerminalDefaultDepositPortfolioFn,
} from "@/lib/terminal/business-account.functions";

const OLDEST_ACTIVE_PORTFOLIO = "__oldest_active_portfolio__";

type CurrentAccountSettings = {
  accountId: string;
  accountName: string;
  accountType: "Personal" | "Business";
  portfolios: Array<{ id: string; name: string }>;
  defaultDepositPortfolioId: string | null;
};

export const Route = createFileRoute("/terminal/settings")({
  loader: () => fetchTerminalCurrentAccountSettingsFn(),
  head: () => ({ meta: [{ title: "Account settings — Redmont Market Access" }] }),
  component: TerminalAccountSettingsPage,
});

function TerminalAccountSettingsPage() {
  const settings = Route.useLoaderData();
  return <TerminalAccountSettingsContent key={settings.accountId} settings={settings} />;
}

function TerminalAccountSettingsContent({
  settings,
}: {
  settings: CurrentAccountSettings;
}) {
  const [selectedPortfolioId, setSelectedPortfolioId] = useState(
    settings.defaultDepositPortfolioId ?? OLDEST_ACTIVE_PORTFOLIO,
  );
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "error">("idle");

  const updateDefaultPortfolio = async (value: string) => {
    const previousValue = selectedPortfolioId;
    setSelectedPortfolioId(value);
    setSaving(true);
    setSaveState("idle");
    try {
      await setTerminalDefaultDepositPortfolioFn({
        data: {
          portfolioId: value === OLDEST_ACTIVE_PORTFOLIO ? null : value,
        },
      });
      setSaveState("saved");
    } catch {
      setSelectedPortfolioId(previousValue);
      setSaveState("error");
    } finally {
      setSaving(false);
    }
  };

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
                A unique account number for this {settings.accountType.toLowerCase()} account.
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

      <section className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 shadow-sm sm:rounded-2xl sm:p-7">
        <div className="max-w-2xl space-y-5">
          <header className="space-y-1.5">
            <h2 className="text-[18px] font-medium tracking-tight sm:text-[20px]">
              Default deposit portfolio
            </h2>
            <p className="text-[13px] leading-relaxed text-[var(--terminal-muted)] sm:text-[14px]">
              Deposits received without a matching deposit command will go to this portfolio.
            </p>
          </header>

          <label htmlFor="default-deposit-portfolio" className="block space-y-2.5">
            <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
              Portfolio
            </span>
            <select
              id="default-deposit-portfolio"
              aria-label="Default deposit portfolio"
              value={selectedPortfolioId}
              onChange={(event) => void updateDefaultPortfolio(event.target.value)}
              disabled={saving || settings.portfolios.length === 0}
              className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value={OLDEST_ACTIVE_PORTFOLIO}>Oldest active portfolio</option>
              {settings.portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </select>
          </label>

          {settings.portfolios.length === 0 ? (
            <p className="text-[13px] text-[var(--terminal-muted)]">
              Create a portfolio in this account before choosing a deposit destination.
            </p>
          ) : null}
          <p
            role="status"
            aria-live="polite"
            className={`min-h-5 text-[12px] ${saveState === "error" ? "text-[var(--terminal-red)]" : "text-[var(--terminal-muted)]"}`}
          >
            {saving
              ? "Saving…"
              : saveState === "saved"
                ? "Saved for this account."
                : saveState === "error"
                  ? "Could not save this setting. Please try again."
                  : ""}
          </p>
        </div>
      </section>
    </div>
  );
}
