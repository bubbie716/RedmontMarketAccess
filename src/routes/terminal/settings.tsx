import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowDownToLine, Building2, Clock3, Eye } from "lucide-react";
import {
  fetchTerminalCurrentAccountSettingsFn,
  setTerminalAutoAddPurchasedStocksToWatchlistFn,
  setTerminalBusinessFirmNameFn,
  setTerminalDefaultDepositPortfolioFn,
} from "@/lib/terminal/business-account.functions";

const OLDEST_ACTIVE_PORTFOLIO = "__oldest_active_portfolio__";
const SETTINGS_SECTIONS = [
  { id: "deposits", label: "Deposits", icon: ArrowDownToLine },
  { id: "withdrawals", label: "Withdrawals", icon: Building2 },
  { id: "watchlist", label: "Watchlist", icon: Eye },
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

type CurrentAccountSettings = {
  accountId: string;
  accountName: string;
  accountType: "Personal" | "Business";
  portfolios: Array<{ id: string; name: string }>;
  defaultDepositPortfolioId: string | null;
  meridianAccountNumberLast4: string | null;
  meridianRecipientName: string | null;
  minecraftFirmName: string | null;
  autoAddPurchasedStocksToWatchlist: boolean;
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
  const [autoAddSecurities, setAutoAddSecurities] = useState(
    settings.autoAddPurchasedStocksToWatchlist,
  );
  const [savingWatchlist, setSavingWatchlist] = useState(false);
  const [watchlistSaveState, setWatchlistSaveState] = useState<"idle" | "saved" | "error">("idle");
  const [businessFirmName, setBusinessFirmName] = useState(settings.minecraftFirmName ?? "");
  const [savingFirmName, setSavingFirmName] = useState(false);
  const [firmNameSaveState, setFirmNameSaveState] = useState<"idle" | "saved" | "error">("idle");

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

  const updateAutoAddSecurities = async (enabled: boolean) => {
    const previousValue = autoAddSecurities;
    setAutoAddSecurities(enabled);
    setSavingWatchlist(true);
    setWatchlistSaveState("idle");
    try {
      await setTerminalAutoAddPurchasedStocksToWatchlistFn({ data: { enabled } });
      setWatchlistSaveState("saved");
    } catch {
      setAutoAddSecurities(previousValue);
      setWatchlistSaveState("error");
    } finally {
      setSavingWatchlist(false);
    }
  };

  const saveBusinessFirmName = async () => {
    if (savingFirmName || !businessFirmName.trim()) return;
    setSavingFirmName(true);
    setFirmNameSaveState("idle");
    try {
      await setTerminalBusinessFirmNameFn({ data: { firmName: businessFirmName } });
      setBusinessFirmName(businessFirmName.trim());
      setFirmNameSaveState("saved");
    } catch {
      setFirmNameSaveState("error");
    } finally {
      setSavingFirmName(false);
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
            {SETTINGS_SECTIONS.filter((section) => section.id !== "withdrawals" || settings.accountType === "Business").map((section) => {
              const selected = activeSection === section.id;
              const SectionIcon = section.icon;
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
                    <SectionIcon className="size-[18px] shrink-0" aria-hidden />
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

                  <div className="mt-4 space-y-3 sm:mt-5">
                    {settings.meridianAccountNumberLast4 ? (
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3.5 py-2 text-[13px]">
                        <span className="min-w-0 truncate text-[var(--terminal-text)]">
                          {settings.meridianRecipientName || "Linked Meridian account"}
                          <span className="ml-2 font-mono text-[var(--terminal-muted)]">•••• {settings.meridianAccountNumberLast4}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--terminal-green)]">Linked</span>
                      </div>
                    ) : null}
                    <div
                      aria-disabled="true"
                      className="flex min-h-11 items-center gap-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3.5 py-2 text-[13px] text-[var(--terminal-muted)]"
                    >
                      <Clock3 className="size-4 shrink-0" aria-hidden />
                      <span>{settings.meridianAccountNumberLast4 ? "Account changes coming soon" : "Coming soon"}</span>
                    </div>
                  </div>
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
          {activeSection === "watchlist" ? (
            <div>
              <header className="mb-6 space-y-1.5">
                <h2 className="text-[20px] font-medium tracking-tight sm:text-[22px]">Watchlist</h2>
                <p className="text-[13px] text-[var(--terminal-muted)] sm:text-[14px]">
                  Choose how purchases from this {settings.accountType.toLowerCase()} account appear in your watchlist.
                </p>
              </header>

              <div className="max-w-3xl rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-5">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--terminal-surface-2)] text-[var(--terminal-green)]">
                      <Eye className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[14px] font-medium leading-5 text-[var(--terminal-text)] sm:text-[15px]">
                        Automatically add purchased securities
                      </h3>
                      <p className="mt-1 text-[12px] leading-4 text-[var(--terminal-muted)] sm:text-[13px]">
                        Add stocks, bonds, and futures to your watchlist when a buy order fills.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAddSecurities}
                    aria-label="Automatically add purchased securities to watchlist"
                    disabled={savingWatchlist}
                    onClick={() => void updateAutoAddSecurities(!autoAddSecurities)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--terminal-bg)] disabled:cursor-wait disabled:opacity-70 ${
                      autoAddSecurities ? "bg-[var(--terminal-green)]" : "bg-[var(--terminal-border)]"
                    }`}
                  >
                    <span
                      className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                        autoAddSecurities ? "translate-x-[22px]" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-4 border-t border-[var(--terminal-border)] pt-3 text-[11px] leading-4 text-[var(--terminal-muted)]">
                  This setting applies to purchases from this account. Each account has its own watchlist.
                </p>
                {savingWatchlist || watchlistSaveState !== "idle" ? (
                  <p
                    role="status"
                    aria-live="polite"
                    className={`mt-3 text-[11px] ${watchlistSaveState === "error" ? "text-[var(--terminal-red)]" : "text-[var(--terminal-muted)]"}`}
                  >
                    {savingWatchlist
                      ? "Saving…"
                      : watchlistSaveState === "saved"
                        ? "Saved for this account."
                        : "Could not save this setting. Please try again."}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          {activeSection === "withdrawals" && settings.accountType === "Business" ? (
            <div>
              <header className="mb-6 space-y-1.5">
                <h2 className="text-[20px] font-medium tracking-tight sm:text-[22px]">Withdrawals</h2>
                <p className="text-[13px] text-[var(--terminal-muted)] sm:text-[14px]">
                  Set the in-game firm that receives withdrawals from this Business Account.
                </p>
              </header>

              <div className="max-w-3xl rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 sm:p-5">
                <label htmlFor="business-in-game-firm-name" className="block space-y-1.5">
                  <span className="text-[12px] font-medium text-[var(--terminal-text)]">In-game firm name</span>
                  <span className="block text-[12px] leading-5 text-[var(--terminal-muted)]">
                    Enter the exact DemocracyCraft firm name without spaces. In-game withdrawal requests from this account will be sent to this firm.
                  </span>
                  <input
                    id="business-in-game-firm-name"
                    value={businessFirmName}
                    onChange={(event) => {
                      setBusinessFirmName(event.target.value.replace(/\s/g, ""));
                      setFirmNameSaveState("idle");
                    }}
                    maxLength={120}
                    autoComplete="organization"
                    disabled={savingFirmName}
                    className="min-h-10 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3 py-2 text-[13px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:opacity-60"
                  />
                </label>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveBusinessFirmName()}
                    disabled={savingFirmName || !businessFirmName.trim()}
                    className="min-h-9 rounded-full bg-[var(--terminal-green-fill)] px-4 text-[12px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingFirmName ? "Saving…" : "Save firm name"}
                  </button>
                  {firmNameSaveState !== "idle" ? (
                    <p
                      role="status"
                      aria-live="polite"
                      className={`text-[11px] ${firmNameSaveState === "error" ? "text-[var(--terminal-red)]" : "text-[var(--terminal-muted)]"}`}
                    >
                      {firmNameSaveState === "saved" ? "Saved for this Business Account." : "Could not save this setting. Please try again."}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
