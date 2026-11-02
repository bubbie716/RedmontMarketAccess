"use client";

import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LogOut } from "lucide-react";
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

export function RedmontUserMenu() {
  const user = useCurrentUser();
  const router = useRouter();
  const logout = useServerFn(logoutUser);
  const getVerificationState = useServerFn(getMinecraftVerificationStateFn);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const userId = user?.id;
  const minecraftVerifiedAt = user?.minecraftVerifiedAt;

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

  async function handleLogout() {
    await logout();
    invalidateRootSessionCache();
    await router.invalidate();
    await router.navigate({ to: "/" });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Open account menu for ${displayName}`}
        title="Account"
        className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface)] py-0.5 pl-2 pr-0.5 text-[12px] font-medium text-[var(--terminal-text)] outline-none hover:bg-[var(--terminal-surface-2)] focus-visible:ring-2 focus-visible:ring-[var(--terminal-green)]"
      >
        Account
        <Avatar className="size-5 border border-[var(--terminal-border)]">
          {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={displayName} /> : null}
          <AvatarFallback className="bg-[var(--terminal-surface-2)] text-[10px]">{initials}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-[var(--menu-surface)] text-[var(--terminal-text)]">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-medium">{displayName}</span>
          <span className="mt-0.5 block text-[11px] text-[var(--terminal-muted)]">Discord account</span>
        </DropdownMenuLabel>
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
