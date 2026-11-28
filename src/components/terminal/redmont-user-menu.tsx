"use client";

import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Check, ChevronDown, LogOut, Plus, Settings2, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCurrentUser } from "@/hooks/use-current-user";
import { logoutUser } from "@/lib/auth/auth.functions";
import { invalidateRootSessionCache } from "@/lib/auth/root-session-cache";
import { getMinecraftVerificationStateFn } from "@/lib/terminal/cash-management.functions";
import { MinecraftVerificationDialog } from "@/components/terminal/cash-management-dialogs";
import {
  fetchTerminalAccountSwitcherContextFn,
  setActiveTerminalBusinessAccountFn,
} from "@/lib/terminal/business-account.functions";
import type { TerminalAccountSwitcherContext } from "@/lib/terminal/types";

export function RedmontUserMenu({ paperTradingEnabled = false }: { paperTradingEnabled?: boolean }) {
  const user = useCurrentUser();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const logout = useServerFn(logoutUser);
  const getVerificationState = useServerFn(getMinecraftVerificationStateFn);
  const getAccountContext = useServerFn(fetchTerminalAccountSwitcherContextFn);
  const setActiveBusinessAccount = useServerFn(setActiveTerminalBusinessAccountFn);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [accountContext, setAccountContext] = useState<TerminalAccountSwitcherContext | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const userId = user?.id;
  const minecraftVerifiedAt = user?.minecraftVerifiedAt;

  useEffect(() => {
    if (!userId) {
      setAccountContext(null);
      return;
    }
    if (!pathname.startsWith("/terminal")) return;
    let active = true;
    void getAccountContext()
      .then((context) => {
        if (active) setAccountContext(context);
      })
      .catch(() => {
        if (active) setAccountContext({ activeBusinessAccountId: null, businessAccounts: [] });
      });
    return () => {
      active = false;
    };
  }, [getAccountContext, pathname, userId]);

  useEffect(() => {
    if (!userId || minecraftVerifiedAt) return;
    let active = true;
    void getVerificationState({ data: {} })
      .then((state) => {
        if (active && state.verified) {
          invalidateRootSessionCache();
          void router.invalidate();
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [getVerificationState, minecraftVerifiedAt, router, userId]);

  if (!user) {
    return <Link to="/" className="rounded-md border border-[var(--terminal-border)] px-3 py-2 text-[12px]">Sign in</Link>;
  }

  const displayName = user.minecraftUsername || user.discordUsername || "Account";
  const initials = displayName.slice(0, 2).toUpperCase();
  const activeBusinessAccountId = paperTradingEnabled
    ? null
    : (accountContext?.activeBusinessAccountId ?? null);
  const isBusinessAccountActive = activeBusinessAccountId !== null;
  const activeBusinessAccount = accountContext?.businessAccounts.find(
    (account) => account.id === activeBusinessAccountId,
  );
  const accountButtonName = !accountContext
    ? "Account"
    : activeBusinessAccount?.legalName ?? (isBusinessAccountActive ? "Business account" : displayName);
  const accountButtonType = accountContext
    ? isBusinessAccountActive
      ? "Business"
      : "Personal"
    : null;
  const accountButtonTitle = accountButtonType
    ? `${accountButtonName} · ${accountButtonType}`
    : "Account";

  async function handleLogout() {
    await logout();
    invalidateRootSessionCache();
    await router.invalidate();
    await router.navigate({ to: "/" });
  }

  async function handleAccountSwitch(businessAccountId: string | null) {
    if (switchingAccount || accountContext?.activeBusinessAccountId === businessAccountId) return;
    setSwitchingAccount(true);
    try {
      const nextContext = await setActiveBusinessAccount({ data: { businessAccountId } });
      setAccountContext(nextContext);
      await router.invalidate();
      await router.navigate({ to: "/terminal" });
    } catch {
      // Keep the current account visible if the selection cannot be saved.
    } finally {
      setSwitchingAccount(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Open account menu for ${accountButtonTitle}`}
        title={accountButtonTitle}
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md bg-transparent py-1 pl-2 pr-1 text-[12px] font-medium text-[var(--terminal-text)] outline-none transition-colors hover:bg-[var(--menu-item-hover)]/50 focus-visible:ring-2 focus-visible:ring-[var(--terminal-green)] sm:min-h-12 sm:gap-2 sm:pr-1.5"
      >
        <span className="min-w-0 text-left leading-tight">
          <span className="block max-w-[5.75rem] truncate text-[12px] sm:max-w-[9rem] sm:text-[14px] lg:max-w-[12rem]">
            {accountButtonName}
          </span>
          {accountButtonType ? (
            <span className="mt-0.5 hidden items-center gap-1 text-[10px] leading-tight text-[var(--terminal-muted)] sm:flex">
              {isBusinessAccountActive ? (
                <Building2 className="size-3" aria-hidden />
              ) : (
                <UserRound className="size-3" aria-hidden />
              )}
              <span>{accountButtonType}</span>
            </span>
          ) : null}
        </span>
        <Avatar className="size-5 shrink-0 border border-[var(--terminal-border)] sm:size-7">
          {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={displayName} /> : null}
          <AvatarFallback className="bg-[var(--terminal-surface-2)] text-[10px]">{initials}</AvatarFallback>
        </Avatar>
        <ChevronDown className="size-3 shrink-0 text-[var(--terminal-muted)]" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-[var(--menu-surface)] text-[var(--terminal-text)]">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-medium">{displayName}</span>
          <span className="mt-0.5 block text-[11px] text-[var(--terminal-muted)]">Discord account</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="px-2 py-1.5 font-mono text-[10px] font-normal uppercase tracking-[0.14em] text-[var(--terminal-muted)]">
          Accounts
        </DropdownMenuLabel>
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          disabled={switchingAccount || paperTradingEnabled}
          onSelect={() => void handleAccountSwitch(null)}
        >
          <span className="flex size-4 items-center justify-center">
            {paperTradingEnabled || accountContext?.activeBusinessAccountId === null ? (
              <Check className="size-3.5 text-[var(--terminal-green)]" aria-hidden />
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px]">{displayName}</span>
            <span className="block text-[11px] text-[var(--terminal-muted)]">Personal</span>
          </span>
        </DropdownMenuItem>
        {accountContext?.businessAccounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            className="cursor-pointer gap-2"
            disabled={switchingAccount || paperTradingEnabled}
            onSelect={() => void handleAccountSwitch(account.id)}
          >
            <span className="flex size-4 items-center justify-center">
              {!paperTradingEnabled && accountContext.activeBusinessAccountId === account.id ? (
                <Check className="size-3.5 text-[var(--terminal-green)]" aria-hidden />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{account.legalName}</span>
              <span className="block text-[11px] text-[var(--terminal-muted)]">Business</span>
            </span>
          </DropdownMenuItem>
        ))}
        {paperTradingEnabled ? (
          <>
            <DropdownMenuItem disabled className="gap-2">
              <Plus className="size-3.5" aria-hidden />
              Open a business account
            </DropdownMenuItem>
            <p className="px-2 py-2 text-[11px] leading-relaxed text-[var(--terminal-muted)]">
              Account switching is paused while Paper Trading Mode is enabled.
            </p>
          </>
        ) : (
          <DropdownMenuItem asChild className="cursor-pointer gap-2">
            <Link to="/terminal/accounts/new">
              <Plus className="size-3.5" aria-hidden />
              Open a business account
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {!user.minecraftVerifiedAt ? (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => setVerificationOpen(true)}
          >
            Link Minecraft account
          </DropdownMenuItem>
        ) : null}
        {!user.minecraftVerifiedAt ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem asChild className="cursor-pointer gap-2">
          <Link to="/terminal/settings">
            <Settings2 className="size-3.5" aria-hidden />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer" onSelect={() => void handleLogout()}>
          <LogOut className="mr-2 size-3.5" aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
      <MinecraftVerificationDialog
        open={verificationOpen}
        onOpenChange={setVerificationOpen}
      />
    </DropdownMenu>
  );
}
