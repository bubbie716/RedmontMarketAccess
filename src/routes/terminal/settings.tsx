import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowDownToLine, Link2, Unlink2 } from "lucide-react";
import {
  fetchTerminalCurrentAccountSettingsFn,
  setTerminalMeridianAccountFn,
  setTerminalDefaultDepositPortfolioFn,
} from "@/lib/terminal/business-account.functions";

const OLDEST_ACTIVE_PORTFOLIO = "__oldest_active_portfolio__";
const SETTINGS_SECTIONS = [{ id: "deposits", label: "Deposits" }] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

type CurrentAccountSettings = {
  accountId: string;
  accountName: string;
  accountType: "Personal" | "Business";
  portfolios: Array<{ id: string; name: string }>;
  defaultDepositPortfolioId: string | null;
  meridianAccountNumberLast4: string | null;
  meridianRecipientName: string | null;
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

function TerminalAccountSettingsContent({ settings }: { settings: CurrentAccountSettings }) {
  const [activeSection, setActiveSection] = useState<SettingsSection>("deposits");
  const [selectedPortfolioId, setSelectedPortfolioId] = useState(
    settings.defaultDepositPortfolioId ?? OLDEST_ACTIVE_PORTFOLIO,
  );
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "error">("idle");
  const [meridianAccountInput, setMeridianAccountInput] = useState("");
  const [linkedMeridianAccount, setLinkedMeridianAccount] = useState({
    last4: settings.meridianAccountNumberLast4,
    recipientName: settings.meridianRecipientName,
  });
  const [meridianSaving, setMeridianSaving] = useState(false);
  const [meridianSaveState, setMeridianSaveState] = useState<"idle" | "saved" | "removed" | "error">("idle");
  const [meridianError, setMeridianError] = useState<string | null>(null);

  const updateMeridianAccount = async (accountNumber: string | null) => {
    setMeridianSaving(true);
    setMeridianSaveState("idle");
    setMeridianError(null);
    try {
      const result = await setTerminalMeridianAccountFn({ data: { accountNumber } });
      setLinkedMeridianAccount({ last4: result.last4, recipientName: result.recipientName });
      setMeridianAccountInput("");
      setMeridianSaveState(result.linked ? "saved" : "removed");
    } catch (error) {
      setMeridianError(error instanceof Error ? error.message : "Could not update the linked account.");
      setMeridianSaveState("error");
    } finally {
      setMeridianSaving(false);
    }
  };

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
    <div className="mx-auto w-full max-w-6xl space-y-6 py-8 sm:py-10">
      <header className="space-y-2">
        <h1 className="text-[28px] font-medium tracking-tight sm:text-[32px]">Settings</h1>
        <p className="text-[14px] text-[var(--terminal-muted)] sm:text-[15px]">
          Manage settings for the account you’re currently using.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Settings sections"
          className="h-fit rounded-2xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-3 shadow-sm"
        >
          <ul className="space-y-1">
            {SETTINGS_SECTIONS.map((section) => {
              const selected = activeSection === section.id;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => setActiveSection(section.id)}
                    className={`flex min-h-11 w-full items-center gap-3 border-r-[3px] px-4 py-2.5 text-left text-[14px] transition-colors sm:text-[15px] ${
                      selected
                        ? "border-[var(--terminal-green)] bg-[var(--terminal-green)]/10 text-[var(--terminal-green)]"
                        : "border-transparent text-[var(--terminal-muted)] hover:bg-[var(--terminal-surface-2)] hover:text-[var(--terminal-text)]"
                    }`}
                  >
                    <ArrowDownToLine className="size-[18px] shrink-0" aria-hidden />
                    <span>{section.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="min-w-0 rounded-2xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 shadow-sm sm:p-7">
          {activeSection === "deposits" ? (
            <div>
              <header className="mb-6 space-y-1.5">
                <h2 className="text-[20px] font-medium tracking-tight sm:text-[22px]">Deposits</h2>
                <p className="text-[13px] text-[var(--terminal-muted)] sm:text-[14px]">
                  Manage deposit settings for this {settings.accountType.toLowerCase()} account.
                </p>
              </header>

              <div className="max-w-3xl">
                <section className="pb-6">
                  <div className="flex items-center gap-3">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[var(--terminal-surface-2)]">
                      <img
                        src="/meridian-bank-mark.png"
                        alt=""
                        aria-hidden="true"
                        width={48}
                        height={48}
                        loading="eager"
                        decoding="sync"
                        fetchPriority="high"
                        className="size-12 object-contain"
                      />
                    </span>
                    <div className="min-w-0 sm:relative sm:h-12 sm:flex-1">
                      <h3 className="text-[16px] font-medium leading-5 tracking-tight sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 sm:text-[17px]">
                        Meridian Bank Account Number
                      </h3>
                      <p className="mt-1 text-[12px] leading-4 text-[var(--terminal-muted)] sm:absolute sm:bottom-0 sm:left-0 sm:mt-0 sm:text-[13px] sm:leading-4">
                        Link a Meridian account for deposits and withdrawals on this {settings.accountType.toLowerCase()} account.
                      </p>
                    </div>
                  </div>

                  <form
                    className="mt-4 space-y-3 sm:mt-5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (meridianAccountInput.trim()) void updateMeridianAccount(meridianAccountInput.trim());
                    }}
                  >
                    {linkedMeridianAccount.last4 ? (
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3.5 py-2 text-[13px]">
                        <span className="min-w-0 truncate text-[var(--terminal-text)]">
                          {linkedMeridianAccount.recipientName || "Linked Meridian account"}
                          <span className="ml-2 font-mono text-[var(--terminal-muted)]">•••• {linkedMeridianAccount.last4}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--terminal-green)]">Linked</span>
                      </div>
                    ) : null}
                    <label className="block space-y-1.5">
                      <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
                        {linkedMeridianAccount.last4 ? "Replace account number" : "Account number"}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        autoComplete="off"
                        value={meridianAccountInput}
                        onChange={(event) => setMeridianAccountInput(event.target.value.replace(/\D/g, "").slice(0, 8))}
                        placeholder="Enter 8-digit Meridian account number"
                        aria-label="Meridian account number"
                        disabled={meridianSaving}
                        className="min-h-10 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-1.5 text-[13px] text-[var(--terminal-text)] outline-none placeholder:text-[var(--terminal-muted)] focus:border-[var(--terminal-green)] disabled:opacity-60"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={meridianSaving || !/^\d{8}$/.test(meridianAccountInput.replace(/\s+/g, ""))}
                        className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[var(--terminal-green-fill)] px-4 text-[12px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Link2 className="size-3.5" aria-hidden />
                        {meridianSaving ? "Saving…" : linkedMeridianAccount.last4 ? "Update account" : "Link account"}
                      </button>
                      {linkedMeridianAccount.last4 ? (
                        <button
                          type="button"
                          disabled={meridianSaving}
                          onClick={() => void updateMeridianAccount(null)}
                          className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--terminal-border)] px-4 text-[12px] text-[var(--terminal-muted)] hover:text-[var(--terminal-text)] disabled:opacity-50"
                        >
                          <Unlink2 className="size-3.5" aria-hidden />
                          Remove
                        </button>
                      ) : null}
                    </div>
                    <p className="text-[11px] leading-4 text-[var(--terminal-muted)]">
                      Your number is encrypted and shown here only by its last four digits. We verify it with Meridian and check your verified Minecraft recipient.
                    </p>
                    {meridianError ? (
                      <p role="alert" className="text-[11px] text-[var(--terminal-red)]">{meridianError}</p>
                    ) : meridianSaveState !== "idle" && meridianSaveState !== "error" ? (
                      <p role="status" className="text-[11px] text-[var(--terminal-green)]">
                        {meridianSaveState === "saved" ? "Meridian account linked to this account." : "Meridian account removed."}
                      </p>
                    ) : null}
                  </form>
                </section>

                <section className="border-t border-[var(--terminal-border)] pt-6">
                  <header className="mb-4 space-y-1">
                    <h3 className="text-[16px] font-medium tracking-tight sm:text-[17px]">
                      Default deposit portfolio
                    </h3>
                    <p className="text-[12px] leading-4 text-[var(--terminal-muted)] sm:text-[13px] sm:leading-5">
                      Deposits received without a matching deposit command will go to this portfolio.
                    </p>
                  </header>

                  <label htmlFor="default-deposit-portfolio" className="block space-y-1.5">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
                      Portfolio
                    </span>
                    <select
                      id="default-deposit-portfolio"
                      aria-label="Default deposit portfolio"
                      value={selectedPortfolioId}
                      onChange={(event) => void updateDefaultPortfolio(event.target.value)}
                      disabled={saving || settings.portfolios.length === 0}
                      className="min-h-10 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-1.5 text-[13px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:cursor-not-allowed disabled:opacity-60"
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
                    <p className="mt-3 text-[12px] text-[var(--terminal-muted)]">
                      Create a portfolio in this account before choosing a deposit destination.
                    </p>
                  ) : null}
                  {saving || saveState !== "idle" ? (
                    <p
                      role="status"
                      aria-live="polite"
                      className={`mt-3 text-[11px] ${saveState === "error" ? "text-[var(--terminal-red)]" : "text-[var(--terminal-muted)]"}`}
                    >
                      {saving
                        ? "Saving…"
                        : saveState === "saved"
                          ? "Saved for this account."
                          : "Could not save this setting. Please try again."}
                    </p>
                  ) : null}
                </section>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
