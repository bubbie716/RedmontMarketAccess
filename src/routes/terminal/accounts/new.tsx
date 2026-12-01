import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useId, useState, type FormEvent } from "react";
import { Building2 } from "lucide-react";
import { createTerminalBusinessAccountFn } from "@/lib/terminal/business-account.functions";
import type { TerminalBusinessTypeCode } from "@/lib/terminal/types";

export const Route = createFileRoute("/terminal/accounts/new")({
  head: () => ({ meta: [{ title: "Open a business account — Redmont Market Access" }] }),
  component: OpenBusinessAccountPage,
});

function OpenBusinessAccountPage() {
  const navigate = useNavigate();
  const createAccount = useServerFn(createTerminalBusinessAccountFn);
  const legalNameId = useId();
  const minecraftFirmNameId = useId();
  const businessTypeId = useId();
  const companyDocketUrlId = useId();
  const descriptionId = useId();
  const authorizationId = useId();
  const [legalName, setLegalName] = useState("");
  const [minecraftFirmName, setMinecraftFirmName] = useState("");
  const [businessType, setBusinessType] = useState<TerminalBusinessTypeCode | "">("");
  const [companyDocketUrl, setCompanyDocketUrl] = useState("");
  const [description, setDescription] = useState("");
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await createAccount({
        data: {
          legalName,
          minecraftFirmName,
          businessType: businessType as TerminalBusinessTypeCode,
          companyDocketUrl,
          description,
          authorizationConfirmed,
        },
      });
      await navigate({ to: "/terminal" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the business account.");
    } finally {
      setBusy(false);
    }
  }

  const requiresCompanyDocket = businessType === "LLC" || businessType === "CORPORATION";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-7 py-8 sm:py-12">
      <header className="space-y-3">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-[var(--terminal-green)]/10 text-[var(--terminal-green)]">
          <Building2 className="size-5" aria-hidden />
        </span>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
            Business account
          </p>
          <h1 className="mt-1 text-[26px] font-medium tracking-tight sm:text-[30px]">
            Open a new account
          </h1>
          <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-[var(--terminal-muted)]">
            Add a business account for its own portfolios, cash, holdings, and orders. You can
            switch between accounts from the Account menu.
          </p>
        </div>
      </header>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-5 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-5 sm:p-7"
      >
        <label htmlFor={legalNameId} className="block space-y-2.5">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            Legal business name
          </span>
          <input
            id={legalNameId}
            required
            maxLength={160}
            autoComplete="organization"
            value={legalName}
            onChange={(event) => {
              setLegalName(event.target.value);
              setAuthorizationConfirmed(false);
            }}
            disabled={busy}
            className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:opacity-60"
          />
        </label>

        <label htmlFor={minecraftFirmNameId} className="block space-y-2.5">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            In-game firm name
          </span>
          <input
            id={minecraftFirmNameId}
            required
            maxLength={120}
            autoComplete="organization"
            value={minecraftFirmName}
            onChange={(event) => setMinecraftFirmName(event.target.value.replace(/\s/g, ""))}
            disabled={busy}
            placeholder="Exact firm name in DemocracyCraft"
            className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-[14px] text-[var(--terminal-text)] outline-none placeholder:text-[var(--terminal-muted)] focus:border-[var(--terminal-green)] disabled:opacity-60"
          />
          <span className="block text-[12px] leading-relaxed text-[var(--terminal-muted)]">
            Enter the exact firm name without spaces. In-game withdrawals from this Business Account will be sent to this firm.
          </span>
        </label>

        <label htmlFor={businessTypeId} className="block space-y-2.5">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            Business type
          </span>
          <select
            id={businessTypeId}
            required
            value={businessType}
            onChange={(event) => {
              const nextType = event.target.value as TerminalBusinessTypeCode | "";
              setBusinessType(nextType);
              if (nextType !== "LLC" && nextType !== "CORPORATION") setCompanyDocketUrl("");
            }}
            disabled={busy}
            className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:opacity-60"
          >
            <option value="">Select business type</option>
            <option value="LLC">LLC</option>
            <option value="CORPORATION">Corporation</option>
            <option value="SOLE_PROPRIETORSHIP">Sole proprietorship</option>
          </select>
        </label>

        {requiresCompanyDocket ? (
          <label htmlFor={companyDocketUrlId} className="block space-y-2.5">
            <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
              Company docket link
            </span>
            <input
              id={companyDocketUrlId}
              type="url"
              required
              maxLength={2_048}
              autoComplete="url"
              placeholder="https://www.democracycraft.net/threads/your-company.12345/"
              value={companyDocketUrl}
              onChange={(event) => setCompanyDocketUrl(event.target.value)}
              disabled={busy}
              className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2 text-[14px] text-[var(--terminal-text)] outline-none placeholder:text-[var(--terminal-muted)] focus:border-[var(--terminal-green)] disabled:opacity-60"
            />
            <span className="block text-[12px] leading-relaxed text-[var(--terminal-muted)]">
              Required for LLCs and corporations. Paste the URL itself, starting with
              {" "}https://www.democracycraft.net/threads/.
            </span>
          </label>
        ) : null}

        <label htmlFor={descriptionId} className="block space-y-2.5">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
            Business description
          </span>
          <textarea
            id={descriptionId}
            required
            maxLength={1_000}
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            disabled={busy}
            className="w-full resize-y rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2.5 text-[14px] leading-relaxed text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)] disabled:opacity-60"
          />
          <span className="block text-right text-[11px] text-[var(--terminal-muted)]">
            {description.length}/1,000
          </span>
        </label>

        <label
          htmlFor={authorizationId}
          className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-3.5 text-[13px] leading-relaxed text-[var(--terminal-text)]"
        >
          <input
            id={authorizationId}
            type="checkbox"
            required
            checked={authorizationConfirmed}
            onChange={(event) => setAuthorizationConfirmed(event.target.checked)}
            disabled={busy}
            className="mt-0.5 size-4 shrink-0 accent-[var(--terminal-green)]"
          />
          <span>
            I am authorized to open and operate this account for{" "}
            <span className="font-medium">{legalName.trim() || "the business"}</span>.
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-[13px] text-[var(--terminal-red)]">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--terminal-border)] pt-4">
          <Link
            to="/terminal"
            className="inline-flex min-h-10 items-center rounded-md border border-[var(--terminal-border)] px-4 text-[13px] text-[var(--terminal-text)] hover:bg-[var(--terminal-surface-2)]"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={
              busy ||
              !legalName.trim() ||
              !minecraftFirmName.trim() ||
              !businessType ||
              !description.trim() ||
              !authorizationConfirmed
            }
            className="inline-flex min-h-10 items-center rounded-md bg-[var(--terminal-green-fill)] px-4 text-[13px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Opening account…" : "Open account"}
          </button>
        </div>
      </form>
    </div>
  );
}
