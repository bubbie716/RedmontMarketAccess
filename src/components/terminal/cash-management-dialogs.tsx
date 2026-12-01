"use client";

import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownUp } from "lucide-react";
import {
  cancelTerminalDepositInstructionFn,
  checkMinecraftVerificationNowFn,
  createTerminalDepositInstructionFn,
  getMinecraftVerificationStateFn,
  getTerminalCashManagementStateFn,
  fetchTerminalWithdrawalOptionsFn,
  requestTerminalWithdrawalFn,
  startMinecraftVerificationFn,
  transferTerminalCashFn,
} from "@/lib/terminal/cash-management.functions";
import { fetchTerminalTransferPortfoliosFn } from "@/lib/terminal/business-account.functions";
import { useCurrentUser } from "@/hooks/use-current-user";
import { invalidateRootSessionCache } from "@/lib/auth/root-session-cache";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type VerificationChallenge = {
  id: string;
  status: "PENDING" | "EXPIRED" | "VERIFIED";
  minecraftUsername: string;
  amountCents: number;
  expiresAt: string;
};

type VerificationPayment = {
  amountCents: number;
  status: string;
  failureCode: string | null;
  portfolioName: string | null;
};

type DepositInstruction = {
  id: string;
  amountCents: number;
  command: string;
  status: "PENDING" | "ROUTING";
};

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function commandForVerification(challenge: VerificationChallenge): string {
  return `/db pay into RMA ${(challenge.amountCents / 100).toFixed(2)}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function useCopyCommand() {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const copy = useCallback(async (value: string) => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopyError("Copy is unavailable in this browser. Select the command and copy it manually.");
    }
  }, []);

  return { copied, copyError, copy };
}

export function MinecraftVerificationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const user = useCurrentUser();
  const router = useRouter();
  const startFn = useServerFn(startMinecraftVerificationFn);
  const stateFn = useServerFn(getMinecraftVerificationStateFn);
  const checkFn = useServerFn(checkMinecraftVerificationNowFn);
  const [username, setUsername] = useState(user?.minecraftUsername ?? "");
  const usernameRef = useRef(username);
  usernameRef.current = username;
  const [challenge, setChallenge] = useState<VerificationChallenge | null>(null);
  const [verifiedUsername, setVerifiedUsername] = useState<string | null>(null);
  const [verificationPayment, setVerificationPayment] = useState<VerificationPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingNow, setCheckingNow] = useState(false);
  const [checkedChallengeId, setCheckedChallengeId] = useState<string | null>(null);
  const checkedChallengeIdRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const verifiedHandledRef = useRef(false);
  const { copied, copyError, copy } = useCopyCommand();

  const handleVerified = useCallback((name: string | null) => {
    if (verifiedHandledRef.current) return;
    verifiedHandledRef.current = true;
    setVerifiedUsername(name || usernameRef.current.trim() || "Minecraft account");
    setChallenge(null);
    invalidateRootSessionCache();
    void router.invalidate();
  }, [router]);

  const refreshStatus = useCallback(async (challengeId?: string) => {
    try {
      const result = await stateFn({ data: challengeId ? { challengeId } : {} });
      if (result.verified) {
        setVerificationPayment(result.verificationPayment as VerificationPayment | null);
        handleVerified(result.minecraftUsername);
        return;
      }
      setVerificationPayment(null);
      setVerifiedUsername(null);
      setChallenge(result.challenge as VerificationChallenge | null);
    } catch (refreshError) {
      setError(errorMessage(refreshError));
    }
  }, [handleVerified, stateFn]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setVerificationPayment(null);
    void refreshStatus();
  }, [handleVerified, open, refreshStatus, user?.minecraftUsername, user?.minecraftVerifiedAt]);

  useEffect(() => {
    if (!open || !challenge || challenge.status !== "PENDING") return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      if (cancelled) return;
      await refreshStatus(challenge.id);
      if (!cancelled) timer = window.setTimeout(poll, 5_000);
    };
    timer = window.setTimeout(poll, 5_000);
    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [challenge, open, refreshStatus]);

  async function requestAmount() {
    setBusy(true);
    setError(null);
    try {
      const result = await startFn({ data: { minecraftUsername: username } });
      if (result.verified) {
        await refreshStatus();
      } else {
        setChallenge(result.challenge as VerificationChallenge | null);
      }
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function checkNow() {
    if (!challenge || checkedChallengeIdRef.current === challenge.id) return;
    checkedChallengeIdRef.current = challenge.id;
    setCheckedChallengeId(challenge.id);
    setCheckingNow(true);
    setError(null);
    try {
      await checkFn({ data: { challengeId: challenge.id } });
      await refreshStatus(challenge.id);
    } catch (checkError) {
      setError(errorMessage(checkError));
    } finally {
      setCheckingNow(false);
    }
  }

  const verificationCommand = challenge ? commandForVerification(challenge) : "";
  const expired = challenge?.status === "EXPIRED";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90dvh,44rem)] overflow-y-auto rounded-2xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link Minecraft account</DialogTitle>
          <DialogDescription>
            Verify the Minecraft account you use to deposit into RMA. You only need to do this once.
          </DialogDescription>
        </DialogHeader>

        {verifiedUsername ? (
          <div role="status" className="rounded-xl border border-[var(--terminal-green)]/25 bg-[var(--terminal-green)]/10 p-4 text-[13px]">
            Minecraft account <strong>{verifiedUsername}</strong> is verified and linked to your RMA account.
            <p className="mt-2 text-[12px] text-[var(--terminal-muted)]">
              {verificationPayment?.status === "CREDITED" ? (
                `Your ${dollars(verificationPayment.amountCents)} verification payment was added to ${verificationPayment.portfolioName ?? "your personal portfolio"}.`
              ) : verificationPayment?.status === "FAILED" ? (
                `Your ${dollars(verificationPayment.amountCents)} verification payment was not credited. Contact RMA support before sending another payment.`
              ) : verificationPayment ? (
                `Your ${dollars(verificationPayment.amountCents)} verification payment is still processing. It will be credited to your oldest active personal portfolio after TSE confirms receipt; you do not need to send it again.`
              ) : (
                "RMA credits the verification payment to your oldest active personal portfolio after TSE confirms receipt."
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {!challenge || expired ? (
              <>
                <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
                  <span>Minecraft username</span>
                  <input
                    autoComplete="off"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Minecraft username"
                    className="min-h-11 w-full rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
                  />
                </label>
                <p className="text-[12px] leading-relaxed text-[var(--terminal-muted)]">
                  Bedrock players: include a period at the start of your username. A new amount replaces any earlier verification amount.
                </p>
                <button
                  type="button"
                  disabled={busy || username.trim().length === 0}
                  onClick={() => void requestAmount()}
                  className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)] transition-transform duration-200 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transform-none"
                >
                  {busy ? "Checking account…" : expired ? "New verification amount" : "Verify now"}
                </button>
              </>
            ) : null}

            {challenge && !expired ? (
              <div className="space-y-3 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
                    Send this exact amount
                  </p>
                  <p className="mt-1 text-[28px] font-medium tracking-tight">{dollars(challenge.amountCents)}</p>
                  <p className="mt-1 text-[12px] text-[var(--terminal-muted)]">
                    Valid for 15 minutes. This payment will be added to your portfolio after verification.
                  </p>
                </div>
                <CommandBox command={verificationCommand} copied={copied} copy={copy} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={checkingNow || checkedChallengeId === challenge.id}
                    onClick={() => void checkNow()}
                    className="min-h-10 rounded-full border border-[var(--terminal-green)]/35 px-4 text-[12px] font-medium text-[var(--terminal-green)] hover:bg-[var(--terminal-green)]/10 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {checkingNow
                      ? "Checking…"
                      : checkedChallengeId === challenge.id
                        ? "Checked"
                        : "Check now"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void requestAmount()}
                    className="min-h-10 rounded-full border border-[var(--terminal-border)] px-4 text-[12px] text-[var(--terminal-text)] hover:bg-[var(--terminal-surface-2)] disabled:opacity-50"
                  >
                    {busy ? "Getting a new amount…" : "New verification amount"}
                  </button>
                </div>
                <p className="text-[12px] text-[var(--terminal-muted)]">
                  Check now can be used once for this amount. Automatic checks continue about every 5 minutes.
                </p>
              </div>
            ) : null}

            {error ? <p role="alert" className="text-[12px] text-[var(--terminal-red)]">{error}</p> : null}
            {copyError ? <p role="status" className="text-[12px] text-[var(--terminal-muted)]">{copyError}</p> : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CommandBox({
  command,
  copied,
  copy,
}: {
  command: string;
  copied: boolean;
  copy: (value: string) => Promise<void>;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-[11px] text-[var(--terminal-muted)]">Minecraft command</label>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 select-all overflow-x-auto rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3 py-2.5 text-[12px] text-[var(--terminal-text)]">
          {command}
        </code>
        <button
          type="button"
          onClick={() => void copy(command)}
          className="min-h-10 shrink-0 rounded-full border border-[var(--terminal-border)] px-3 text-[12px] text-[var(--terminal-text)] hover:bg-[var(--terminal-surface-2)]"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

type CashPortfolioOption = {
  id: string;
  name: string;
  ownerType?: "personal" | "business";
  ownerLabel?: string;
};

function groupedTransferPortfolioOptions(portfolios: CashPortfolioOption[]) {
  const groups = new Map<string, { label: string; portfolios: CashPortfolioOption[] }>();

  for (const portfolio of portfolios) {
    const label = portfolio.ownerType === "business"
      ? portfolio.ownerLabel || "Business"
      : "Personal";
    const key = `${portfolio.ownerType ?? "personal"}:${label}`;
    const group = groups.get(key) ?? { label, portfolios: [] };
    group.portfolios.push(portfolio);
    groups.set(key, group);
  }

  return Array.from(groups.entries()).map(([key, group]) => (
    <optgroup key={key} label={group.label}>
      {group.portfolios.map((portfolio) => (
        <option key={portfolio.id} value={portfolio.id}>{portfolio.name}</option>
      ))}
    </optgroup>
  ));
}

function cashPortfolioLabel(portfolio: CashPortfolioOption): string {
  const owner = portfolio.ownerType === "business" ? "Business" : "Personal";
  return `${portfolio.name} · ${owner}`;
}

function CashPortfolioSwitcher({
  portfolios,
  portfolioId,
  onChange,
  purpose,
  disabled = false,
}: {
  portfolios: CashPortfolioOption[];
  portfolioId: string;
  onChange: (portfolioId: string) => void;
  purpose: "Deposit" | "Withdrawal";
  disabled?: boolean;
}) {
  if (portfolios.length < 2) return null;

  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2">
      <span className="text-[11px] text-[var(--terminal-muted)]">Portfolio</span>
      <span className="min-w-0">
        <select
          aria-label={`${purpose} portfolio`}
          value={portfolioId}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="max-w-[220px] truncate bg-transparent py-0.5 pl-2 pr-6 text-right text-[12px] font-medium text-[var(--terminal-text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--terminal-green)]/50"
        >
          {portfolios.map((portfolio) => (
            <option key={portfolio.id} value={portfolio.id}>
              {cashPortfolioLabel(portfolio)}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

export function CashManagementActions({
  portfolios,
  paperTradingEnabled = false,
}: {
  portfolios: CashPortfolioOption[];
  paperTradingEnabled?: boolean;
}) {
  const user = useCurrentUser();
  const getTransferPortfolios = useServerFn(fetchTerminalTransferPortfoliosFn);
  const [transferPortfolios, setTransferPortfolios] = useState<CashPortfolioOption[]>(portfolios);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState(portfolios[0]?.id ?? "");
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const verificationTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (paperTradingEnabled) {
      setTransferPortfolios(portfolios);
      return;
    }
    let active = true;
    void getTransferPortfolios()
      .then((allPortfolios) => {
        if (active) setTransferPortfolios(allPortfolios);
      })
      .catch(() => {
        if (active) setTransferPortfolios(portfolios);
      });
    return () => {
      active = false;
    };
  }, [getTransferPortfolios, paperTradingEnabled, portfolios]);

  const selectedPortfolio =
    portfolios.find((portfolio) => portfolio.id === selectedPortfolioId) ?? portfolios[0];

  useEffect(() => () => {
    if (verificationTimerRef.current !== null) {
      window.clearTimeout(verificationTimerRef.current);
    }
  }, []);

  if (!user || !selectedPortfolio) return null;

  function openVerification() {
    setDepositOpen(false);
    setWithdrawalOpen(false);
    if (verificationTimerRef.current !== null) {
      window.clearTimeout(verificationTimerRef.current);
    }
    // Let the current dialog finish closing before mounting the next one. Opening
    // both in the same click lets Radix's dismiss/focus handling close verification.
    verificationTimerRef.current = window.setTimeout(() => {
      verificationTimerRef.current = null;
      setVerificationOpen(true);
    }, 250);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setDepositOpen(true)}
          className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-3.5 py-2 text-[13px] font-medium text-[var(--terminal-green-foreground)] transition-transform duration-200 hover:scale-[1.02] motion-reduce:transform-none"
        >
          Deposit
        </button>
        <button
          type="button"
          onClick={() => setWithdrawalOpen(true)}
          className="min-h-11 rounded-full border border-[var(--terminal-border)] px-3.5 py-2 text-[13px] font-medium text-[var(--terminal-text)] transition-colors duration-200 hover:bg-[var(--terminal-surface-2)]"
        >
          Withdraw
        </button>
        {transferPortfolios.length > 1 ? (
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--terminal-border)] px-3.5 py-2 text-[13px] font-medium text-[var(--terminal-text)] transition-colors duration-200 hover:bg-[var(--terminal-surface-2)]"
          >
            <ArrowDownUp aria-hidden className="size-3.5" />
            Transfer
          </button>
        ) : null}
      </div>

      <DepositDialog
        open={depositOpen}
        onOpenChange={setDepositOpen}
        portfolios={portfolios}
        portfolioId={selectedPortfolio.id}
        portfolioName={selectedPortfolio.name}
        onPortfolioChange={setSelectedPortfolioId}
        onVerifyNow={openVerification}
        paperTradingEnabled={paperTradingEnabled}
      />
      <WithdrawalDialog
        open={withdrawalOpen}
        onOpenChange={setWithdrawalOpen}
        portfolios={portfolios}
        portfolioId={selectedPortfolio.id}
        portfolioName={selectedPortfolio.name}
        onPortfolioChange={setSelectedPortfolioId}
        onVerifyNow={openVerification}
        paperTradingEnabled={paperTradingEnabled}
      />
      <CashTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        portfolios={transferPortfolios}
        initialFromPortfolioId={selectedPortfolio.id}
      />
      {!paperTradingEnabled ? <MinecraftVerificationDialog
        open={verificationOpen}
        onOpenChange={setVerificationOpen}
      /> : null}
    </>
  );
}

function CashTransferDialog({
  open,
  onOpenChange,
  portfolios,
  initialFromPortfolioId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolios: CashPortfolioOption[];
  initialFromPortfolioId: string;
}) {
  const router = useRouter();
  const stateFn = useServerFn(getTerminalCashManagementStateFn);
  const transferFn = useServerFn(transferTerminalCashFn);
  const [fromPortfolioId, setFromPortfolioId] = useState(initialFromPortfolioId);
  const [toPortfolioId, setToPortfolioId] = useState(
    portfolios.find((portfolio) => portfolio.id !== initialFromPortfolioId)?.id ?? "",
  );
  const [amount, setAmount] = useState("");
  const [availableCashCents, setAvailableCashCents] = useState(0);
  const [busy, setBusy] = useState(false);
  const [completedTransfer, setCompletedTransfer] = useState<{
    amountCents: number;
    fromPortfolioName: string;
    toPortfolioName: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstPortfolioId = portfolios[0]?.id ?? "";
  const resolvedInitialFromId = portfolios.some((portfolio) => portfolio.id === initialFromPortfolioId)
    ? initialFromPortfolioId
    : firstPortfolioId;
  const initialToPortfolioId =
    portfolios.find((portfolio) => portfolio.id !== resolvedInitialFromId)?.id ?? "";

  useEffect(() => {
    if (!open) return;
    setFromPortfolioId(resolvedInitialFromId);
    setToPortfolioId(initialToPortfolioId);
    setAmount("");
    setCompletedTransfer(null);
    setError(null);
  }, [initialToPortfolioId, open, resolvedInitialFromId]);

  useEffect(() => {
    if (!open || !fromPortfolioId) return;
    let cancelled = false;
    void stateFn({ data: { portfolioId: fromPortfolioId, allowAnyOwnedPortfolio: true } })
      .then((result) => {
        if (!cancelled) setAvailableCashCents(result.availableCashCents);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [fromPortfolioId, open, stateFn]);

  const fromPortfolio = portfolios.find((portfolio) => portfolio.id === fromPortfolioId);
  const toPortfolio = portfolios.find((portfolio) => portfolio.id === toPortfolioId);
  const hasValidAmount = /^\d{1,8}(?:\.\d{1,2})?$/.test(amount.trim());
  const amountNumber = hasValidAmount ? Number(amount) : 0;
  const amountCents = Number.isFinite(amountNumber) ? Math.round(amountNumber * 100) : 0;
  const canSubmit =
    Boolean(fromPortfolio && toPortfolio) &&
    fromPortfolioId !== toPortfolioId &&
    amountCents > 0 &&
    amountCents <= availableCashCents;

  async function submitTransfer() {
    if (!canSubmit || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await transferFn({
        data: { fromPortfolioId, toPortfolioId, amount },
      });
      setCompletedTransfer({
        amountCents: result.amountCents,
        fromPortfolioName: result.fromPortfolioName,
        toPortfolioName: result.toPortfolioName,
      });
      setAmount("");
      void router.invalidate();
    } catch (transferError) {
      setError(errorMessage(transferError));
    } finally {
      setBusy(false);
    }
  }

  function selectFromPortfolio(nextFromId: string) {
    setFromPortfolioId(nextFromId);
    setAvailableCashCents(0);
    if (toPortfolioId === nextFromId) {
      setToPortfolioId(portfolios.find((portfolio) => portfolio.id !== nextFromId)?.id ?? "");
    }
    setAmount("");
    setCompletedTransfer(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90dvh,44rem)] overflow-y-auto rounded-2xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transfer cash</DialogTitle>
          <DialogDescription>
            Move available cash between your own portfolios. Transfers are instant and have no fee.
          </DialogDescription>
        </DialogHeader>

        {completedTransfer ? (
          <div className="space-y-4">
            <div role="status" className="rounded-xl border border-[var(--terminal-green)]/25 bg-[var(--terminal-green)]/10 p-4 text-[13px]">
              <p className="font-medium">Cash transferred</p>
              <p className="mt-1 text-[var(--terminal-muted)]">
                {dollars(completedTransfer.amountCents)} moved from {completedTransfer.fromPortfolioName} to {completedTransfer.toPortfolioName}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>From</span>
              <select
                aria-label="Transfer cash from portfolio"
                value={fromPortfolioId}
                onChange={(event) => selectFromPortfolio(event.target.value)}
                disabled={busy}
                className="min-h-11 w-full rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
              >
                {groupedTransferPortfolioOptions(portfolios)}
              </select>
            </label>

            <p className="text-[12px] text-[var(--terminal-muted)]">
              Available cash: <strong className="font-medium text-[var(--terminal-text)]">{dollars(availableCashCents)}</strong>
            </p>

            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>To</span>
              <select
                aria-label="Transfer cash to portfolio"
                value={toPortfolioId}
                onChange={(event) => setToPortfolioId(event.target.value)}
                disabled={busy}
                className="min-h-11 w-full rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 text-[14px] text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
              >
                {groupedTransferPortfolioOptions(
                  portfolios.filter((portfolio) => portfolio.id !== fromPortfolioId),
                )}
              </select>
            </label>

            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>Amount in Dollars</span>
              <div className="flex min-h-11 items-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 focus-within:border-[var(--terminal-green)]">
                <span className="mr-2 text-[var(--terminal-muted)]">$</span>
                <input
                  type="number"
                  min="0.01"
                  max={(availableCashCents / 100).toFixed(2)}
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  disabled={busy}
                  className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--terminal-text)] outline-none"
                />
              </div>
            </label>

            {error ? <p role="alert" className="text-[12px] text-[var(--terminal-red)]">{error}</p> : null}
            <DialogFooter>
              <button
                type="button"
                disabled={!canSubmit || busy}
                onClick={() => void submitTransfer()}
                className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Transferring…" : "Transfer cash"}
              </button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DepositDialog({
  open,
  onOpenChange,
  portfolios,
  portfolioId,
  portfolioName,
  onPortfolioChange,
  onVerifyNow,
  paperTradingEnabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolios: CashPortfolioOption[];
  portfolioId: string;
  portfolioName: string;
  onPortfolioChange: (portfolioId: string) => void;
  onVerifyNow: () => void;
  paperTradingEnabled?: boolean;
}) {
  const user = useCurrentUser();
  const stateFn = useServerFn(getTerminalCashManagementStateFn);
  const prepareFn = useServerFn(createTerminalDepositInstructionFn);
  const cancelFn = useServerFn(cancelTerminalDepositInstructionFn);
  const [amount, setAmount] = useState("");
  const [instruction, setInstruction] = useState<DepositInstruction | null>(null);
  const [serviceConfigured, setServiceConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelConfirmationOpen, setCancelConfirmationOpen] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [credited, setCredited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { copied, copyError, copy } = useCopyCommand();
  const activePortfolioIdRef = useRef(portfolioId);
  const instructionRef = useRef<DepositInstruction | null>(null);
  const ignoredDepositInstructionIdsRef = useRef<Set<string>>(new Set());
  activePortfolioIdRef.current = portfolioId;

  useEffect(() => {
    activePortfolioIdRef.current = portfolioId;
    instructionRef.current = null;
    setAmount("");
    setInstruction(null);
    setCancelConfirmationOpen(false);
    setCancelled(false);
    setCredited(false);
    setError(null);
  }, [portfolioId]);

  const loadState = useCallback(async () => {
    const result = await stateFn({ data: { portfolioId } });
    if (activePortfolioIdRef.current !== portfolioId) return result;
    setServiceConfigured(result.depositConnectionConfigured);
    const currentInstruction = result.depositInstruction;
    if (currentInstruction && ignoredDepositInstructionIdsRef.current.has(currentInstruction.id)) {
      instructionRef.current = null;
      setInstruction(null);
      setAmount("");
      setCredited(false);
      setCancelled(true);
    } else if (currentInstruction) {
      const cents = currentInstruction.amountCents;
      const nextInstruction = {
        id: currentInstruction.id,
        amountCents: cents,
        command: `/db pay into RMA ${(cents / 100).toFixed(2)}`,
        status: currentInstruction.status === "ROUTING" ? "ROUTING" : "PENDING",
      } satisfies DepositInstruction;
      setCancelled(false);
      instructionRef.current = nextInstruction;
      setInstruction(nextInstruction);
      setAmount((cents / 100).toFixed(2));
    } else {
      if (instructionRef.current) setCredited(true);
      instructionRef.current = null;
      setInstruction(null);
    }
    return result;
  }, [portfolioId, stateFn]);

  useEffect(() => {
    if (!open || paperTradingEnabled) return;
    setError(null);
    setCredited(false);
    void loadState().catch((loadError) => setError(errorMessage(loadError)));
  }, [loadState, open, paperTradingEnabled]);

  useEffect(() => {
    if (!open || paperTradingEnabled || !instruction) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      if (cancelled) return;
      try {
        const result = await loadState();
        if (result.depositInstruction) {
          timer = window.setTimeout(poll, 5_000);
        }
      } catch {
        if (!cancelled) timer = window.setTimeout(poll, 10_000);
      }
    };
    timer = window.setTimeout(poll, 5_000);
    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [instruction, loadState, open, paperTradingEnabled]);

  async function makeCommand() {
    setBusy(true);
    setError(null);
    setCancelled(false);
    setCredited(false);
    try {
      const result = await prepareFn({ data: { portfolioId, amount } });
      const nextInstruction = result as DepositInstruction;
      instructionRef.current = nextInstruction;
      setInstruction(nextInstruction);
    } catch (prepareError) {
      setError(errorMessage(prepareError));
    } finally {
      setBusy(false);
    }
  }

  async function cancelInstruction() {
    if (!instruction || cancelBusy) return;
    const instructionToCancel = instruction;
    ignoredDepositInstructionIdsRef.current.add(instructionToCancel.id);
    setCancelBusy(true);
    setError(null);
    try {
      await cancelFn({ data: { instructionId: instructionToCancel.id } });
      instructionRef.current = null;
      setInstruction(null);
      setAmount("");
      setCredited(false);
      setCancelled(true);
      setCancelConfirmationOpen(false);
    } catch (cancelError) {
      ignoredDepositInstructionIdsRef.current.delete(instructionToCancel.id);
      setCancelConfirmationOpen(false);
      setError(errorMessage(cancelError));
      try {
        await loadState();
      } catch {
        // Keep the cancellation error visible if refreshing also fails.
      }
    } finally {
      setCancelBusy(false);
    }
  }

  const verified = Boolean(user?.minecraftVerifiedAt);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90dvh,44rem)] overflow-y-auto rounded-2xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Deposit</DialogTitle>
          <DialogDescription>
            Create a deposit command for <strong>{portfolioName}</strong> using your linked Minecraft account.
          </DialogDescription>
        </DialogHeader>

        {paperTradingEnabled ? (
          <div role="status" className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
            Deposits are disabled while paper trading is enabled. Paper accounts use simulated cash and do not accept real deposits.
          </div>
        ) : <>
        <CashPortfolioSwitcher
          portfolios={portfolios}
          portfolioId={portfolioId}
          onChange={onPortfolioChange}
          purpose="Deposit"
          disabled={busy || cancelBusy}
        />

        {!verified ? (
          <div className="space-y-3 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4">
            <p className="text-[13px] leading-relaxed text-[var(--terminal-muted)]">
              Verify your Minecraft account before depositing. Payments sent before linking your account cannot be matched and may be lost.
            </p>
            <button
              type="button"
              onClick={onVerifyNow}
              className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)]"
            >
              Verify now
            </button>
            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>Amount</span>
              <input disabled value={amount} placeholder="Verify first" className="min-h-11 w-full rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-3 text-[14px] opacity-50" />
            </label>
          </div>
        ) : !serviceConfigured && !instruction && !credited ? (
          <div role="status" className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
            Deposits are temporarily unavailable. Please try again later.
          </div>
        ) : credited ? (
          <div role="status" className="rounded-xl border border-[var(--terminal-green)]/25 bg-[var(--terminal-green)]/10 p-4 text-[13px]">
            Deposit received. The funds were added to {portfolioName}.
          </div>
        ) : instruction ? (
          instruction.status === "ROUTING" ? (
            <div role="status" className="space-y-2 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
              <p className="font-medium text-[var(--terminal-text)]">Deposit received</p>
              <p>Your balance will update automatically. You do not need to send the payment again.</p>
            </div>
          ) : (
          <div className="space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--terminal-muted)]">Deposit amount</p>
              <p className="mt-1 text-[25px] font-medium">{dollars(instruction.amountCents)}</p>
              <p className="mt-1 text-[12px] text-[var(--terminal-muted)]">
                Paste this command into Minecraft to make your deposit.
              </p>
            </div>
            <CommandBox command={instruction.command} copied={copied} copy={copy} />
            <div className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-3 text-[12px] leading-relaxed text-[var(--terminal-muted)]">
              Send this exact amount using your linked Minecraft account to deposit into {portfolioName}. Payments without a matching open command go to the default deposit portfolio for the account selected when the payment is processed.
            </div>
            {cancelConfirmationOpen ? (
              <div className="space-y-3 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-3">
                <p className="text-[12px] leading-relaxed text-[var(--terminal-muted)]">
                  Cancel this deposit command? If you already sent the payment, it may still be credited to the default deposit portfolio for the account selected when the payment is processed.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => setCancelConfirmationOpen(false)}
                    className="min-h-10 rounded-full border border-[var(--terminal-border)] px-4 text-[12px] text-[var(--terminal-text)] disabled:opacity-50"
                  >
                    Keep command
                  </button>
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void cancelInstruction()}
                    className="min-h-10 rounded-full border border-[var(--terminal-red)]/40 px-4 text-[12px] text-[var(--terminal-red)] disabled:opacity-50"
                  >
                    {cancelBusy ? "Cancelling…" : "Cancel command"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => setCancelConfirmationOpen(true)}
                className="min-h-10 rounded-full border border-[var(--terminal-border)] px-4 text-[12px] text-[var(--terminal-muted)] hover:bg-[var(--terminal-surface-2)] disabled:opacity-50"
              >
                Cancel deposit command
              </button>
            )}
          </div>
          )
        ) : (
          <div className="space-y-4">
            {cancelled ? (
              <p role="status" className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-3 text-[12px] text-[var(--terminal-muted)]">
                Deposit command cancelled. You can create another whenever you’re ready.
              </p>
            ) : null}
            <p className="text-[12px] leading-relaxed text-[var(--terminal-muted)]">
              You can skip this form and pay any amount directly in Minecraft with{" "}
              <code className="rounded bg-[var(--terminal-bg)] px-1.5 py-0.5 text-[11px] text-[var(--terminal-text)]">
                /db pay into RMA {"{amount}"}
              </code>
              . Payments without a matching open command go to the default deposit portfolio for the account selected when the payment is processed.
            </p>
            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>Amount in Dollars</span>
              <div className="flex min-h-11 items-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 focus-within:border-[var(--terminal-green)]">
                <span className="mr-2 text-[var(--terminal-muted)]">$</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--terminal-text)] outline-none"
                />
              </div>
            </label>
            <button
              type="button"
              disabled={busy || !amount.trim()}
              onClick={() => void makeCommand()}
              className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Preparing command…" : "Create deposit command"}
            </button>
          </div>
        )}
        {error ? <p role="alert" className="text-[12px] text-[var(--terminal-red)]">{error}</p> : null}
        {copyError ? <p role="status" className="text-[12px] text-[var(--terminal-muted)]">{copyError}</p> : null}
        </>}
      </DialogContent>
    </Dialog>
  );
}

function WithdrawalDialog({
  open,
  onOpenChange,
  portfolios,
  portfolioId,
  portfolioName,
  onPortfolioChange,
  onVerifyNow,
  paperTradingEnabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolios: CashPortfolioOption[];
  portfolioId: string;
  portfolioName: string;
  onPortfolioChange: (portfolioId: string) => void;
  onVerifyNow: () => void;
  paperTradingEnabled?: boolean;
}) {
  const user = useCurrentUser();
  const router = useRouter();
  const stateFn = useServerFn(getTerminalCashManagementStateFn);
  const withdrawalOptionsFn = useServerFn(fetchTerminalWithdrawalOptionsFn);
  const requestFn = useServerFn(requestTerminalWithdrawalFn);
  const selectedPortfolio = portfolios.find((portfolio) => portfolio.id === portfolioId);
  const isBusinessPortfolio = selectedPortfolio?.ownerType === "business";
  const [amount, setAmount] = useState("");
  const [availableCashCents, setAvailableCashCents] = useState(0);
  const [destination, setDestination] = useState<"PLAYER" | "MERIDIAN">("PLAYER");
  const [meridianOption, setMeridianOption] = useState<{
    meridianAvailable: boolean;
    meridianLast4: string | null;
    meridianRecipientName: string | null;
    inGameFirmName: string | null;
  }>({ meridianAvailable: false, meridianLast4: null, meridianRecipientName: null, inGameFirmName: null });
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState<{
    id: string;
    amountCents: number;
    minecraftUsername: string;
    payoutFirmName: string | null;
    destination: "PLAYER" | "MERIDIAN";
    meridianLast4: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAmount("");
    setAvailableCashCents(0);
    setDestination("PLAYER");
    setMeridianOption({ meridianAvailable: false, meridianLast4: null, meridianRecipientName: null, inGameFirmName: null });
    setRequest(null);
    setError(null);
  }, [portfolioId]);

  useEffect(() => {
    if (!open || paperTradingEnabled) return;
    let cancelled = false;
    void withdrawalOptionsFn({ data: { portfolioId } })
      .then((result) => {
        if (!cancelled) {
          setMeridianOption(result);
          if (!result.meridianAvailable) setDestination("PLAYER");
        }
      })
      .catch(() => {
        if (!cancelled) setMeridianOption({ meridianAvailable: false, meridianLast4: null, meridianRecipientName: null, inGameFirmName: null });
      });
    return () => {
      cancelled = true;
    };
  }, [open, paperTradingEnabled, portfolioId, withdrawalOptionsFn]);

  useEffect(() => {
    if (!open || paperTradingEnabled) return;
    let cancelled = false;
    setError(null);
    void stateFn({ data: { portfolioId } })
      .then((result) => {
        if (!cancelled) setAvailableCashCents(result.availableCashCents);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [open, paperTradingEnabled, portfolioId, stateFn]);

  async function submitRequest() {
    setBusy(true);
    setError(null);
    try {
      const result = await requestFn({ data: { portfolioId, amount, destination } });
      setRequest({
        id: result.id,
        amountCents: result.amountCents,
        minecraftUsername: result.minecraftUsername,
        payoutFirmName: result.payoutFirmName,
        destination: result.destination,
        meridianLast4: result.meridianLast4,
      });
      setAmount("");
      void router.invalidate();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      onOpenChange(next);
      if (!next) setRequest(null);
    }}>
      <DialogContent className="max-h-[min(90dvh,44rem)] overflow-y-auto rounded-2xl border-[var(--terminal-border)] bg-[var(--terminal-surface)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request a withdrawal</DialogTitle>
          <DialogDescription>
            Choose where RMA should send your withdrawal. Funds are reserved while your request is pending.
          </DialogDescription>
        </DialogHeader>

        {paperTradingEnabled ? (
          <div role="status" className="rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 text-[13px] leading-relaxed text-[var(--terminal-muted)]">
            Withdrawals are disabled while paper trading is enabled. Paper cash cannot be paid out to a real account.
          </div>
        ) : <>
        <CashPortfolioSwitcher
          portfolios={portfolios}
          portfolioId={portfolioId}
          onChange={onPortfolioChange}
          purpose="Withdrawal"
          disabled={busy || request !== null}
        />

        {!user?.minecraftVerifiedAt ? (
          <div className="space-y-3 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4">
            <p className="text-[13px] leading-relaxed text-[var(--terminal-muted)]">
              Verify your Minecraft account before requesting a withdrawal so RMA can verify the account holder and apply the selected destination.
            </p>
            <button type="button" onClick={onVerifyNow} className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)]">
              Verify now
            </button>
          </div>
        ) : request ? (
          <div role="status" className="space-y-2 rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] p-4 text-[13px]">
            <p className="font-medium">Request submitted</p>
            <p className="text-[var(--terminal-muted)]">
              {dollars(request.amountCents)} is reserved in {portfolioName}. RMA will process it to <strong>{request.destination === "MERIDIAN" ? `Meridian account ending ${request.meridianLast4}` : request.payoutFirmName ?? request.minecraftUsername}</strong>.
            </p>
            <p className="font-mono text-[11px] text-[var(--terminal-muted)]">Request {request.id.slice(-8)}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-4 py-3 text-[12px]">
              <span className="text-[var(--terminal-muted)]">Available in {portfolioName}</span>
              <strong>{dollars(availableCashCents)}</strong>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-[12px] text-[var(--terminal-muted)]">Send withdrawal to</legend>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={destination === "PLAYER"}
                  disabled={busy}
                  onClick={() => setDestination("PLAYER")}
                  className={`min-h-10 rounded-lg border px-3 text-left text-[12px] transition-colors ${destination === "PLAYER" ? "border-[var(--terminal-green)] bg-[var(--terminal-green)]/10 text-[var(--terminal-text)]" : "border-[var(--terminal-border)] text-[var(--terminal-muted)]"}`}
                >
                  In-game · {isBusinessPortfolio ? meridianOption.inGameFirmName || "firm name required" : user.minecraftUsername}
                </button>
                <button
                  type="button"
                  aria-pressed={destination === "MERIDIAN"}
                  disabled={busy || !meridianOption.meridianAvailable}
                  onClick={() => setDestination("MERIDIAN")}
                  className={`min-h-10 rounded-lg border px-3 text-left text-[12px] transition-colors ${destination === "MERIDIAN" ? "border-[var(--terminal-green)] bg-[var(--terminal-green)]/10 text-[var(--terminal-text)]" : "border-[var(--terminal-border)] text-[var(--terminal-muted)]"} disabled:cursor-not-allowed disabled:opacity-45`}
                >
                  Meridian · {meridianOption.meridianAvailable ? `•••• ${meridianOption.meridianLast4}` : "not linked"}
                </button>
              </div>
              {!meridianOption.meridianAvailable ? (
                <p className="text-[11px] text-[var(--terminal-muted)]">
                  Meridian account linking is coming soon.
                </p>
              ) : null}
              {isBusinessPortfolio && !meridianOption.inGameFirmName && destination === "PLAYER" ? (
                <p className="text-[11px] text-[var(--terminal-red)]">
                  Set this account’s in-game firm name in Settings → Withdrawals before requesting an in-game withdrawal.
                </p>
              ) : null}
            </fieldset>
            <label className="block space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
              <span>Amount in Dollars</span>
              <div className="flex min-h-11 items-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 focus-within:border-[var(--terminal-green)]">
                <span className="mr-2">$</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--terminal-text)] outline-none"
                />
              </div>
            </label>
            <p className="text-[12px] text-[var(--terminal-muted)]">
              Payout destination: {destination === "MERIDIAN"
                ? `${meridianOption.meridianRecipientName ?? "Meridian account"} · ending ${meridianOption.meridianLast4}`
                : isBusinessPortfolio
                  ? meridianOption.inGameFirmName ?? "In-game firm name not set"
                  : user.minecraftUsername}
            </p>
            <DialogFooter>
              <button
                type="button"
                disabled={busy || !amount.trim() || (destination === "PLAYER" && isBusinessPortfolio && !meridianOption.inGameFirmName)}
                onClick={() => void submitRequest()}
                className="min-h-11 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Submitting…" : "Request withdrawal"}
              </button>
            </DialogFooter>
          </div>
        )}
        {error ? <p role="alert" className="text-[12px] text-[var(--terminal-red)]">{error}</p> : null}
        </>}
      </DialogContent>
    </Dialog>
  );
}

export function AccountMinecraftVerificationButton({
  className,
}: {
  className?: string;
}) {
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  if (!user || user.minecraftVerifiedAt) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("w-full rounded-md px-2 py-2 text-left text-[13px] hover:bg-[var(--terminal-surface-2)]", className)}
      >
        Link Minecraft account
      </button>
      <MinecraftVerificationDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
