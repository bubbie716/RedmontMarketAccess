"use client";

import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { DiscordIcon, DiscordSignInButton } from "@/components/auth/auth-gate";
import { useCurrentUser } from "@/hooks/use-current-user";
import {
  TERMINAL_POINTER_GLOW_DEFAULT,
  useTerminalPointerGlow,
} from "@/hooks/use-terminal-pointer-glow";
import { useTheme } from "@/components/theme";
import { formatRobinhoodUserDisplayName } from "@/lib/auth/user-display";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/branding/brand-mark";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_denied: "Discord authorization was cancelled.",
  invalid_state: "Login session expired. Please try again.",
  token_exchange_failed: "Could not complete Discord sign-in.",
  oauth_callback_mismatch:
    "Sign-in completed on the wrong domain. Ensure the OAuth callback is configured in production.",
  profile_fetch_failed: "Could not load your Discord profile.",
  oauth_not_configured: "Discord OAuth is not configured on this environment.",
  oauth_callback_not_configured:
    "Discord sign-in is not configured for this site. Contact support.",
  database_not_configured: "The account service is temporarily unavailable. Contact support.",
  session_not_configured: "Sign-in is temporarily unavailable. Contact support.",
  session_failed: "Could not create a login session.",
};

/** Smooth decorative market line — no labels, values, or claims. */
const MARKET_LINE_PATH =
  "M-40 268 C 80 252, 140 220, 220 228 C 310 238, 360 168, 450 176 C 540 184, 600 128, 700 138 C 820 150, 900 96, 1020 108 C 1120 118, 1200 72, 1320 84 C 1400 92, 1480 58, 1560 70";

const MARKET_AREA_PATH = `${MARKET_LINE_PATH} L1560 420 L-40 420 Z`;
const RMA_DISCORD_INVITE = "https://discord.gg/8pbcwDqbt4";

/** Redmont Market Access sign-in — dedicated Discord OAuth for the Redmont brokerage. */
export function TerminalSignInPage({
  redirectTo = "/terminal",
  error,
  variant = "landing",
  message,
  onRetry,
}: {
  redirectTo?: string;
  error?: string;
  variant?: "landing" | "maintenance" | "not-found" | "error";
  message?: string;
  onRetry?: () => void;
}) {
  const user = useCurrentUser();
  const { theme, toggle } = useTheme();
  const errorMessage = error ? ERROR_MESSAGES[error] : undefined;
  const destination = redirectTo.startsWith("/") ? redirectTo : "/terminal";
  const rootRef = useRef<HTMLDivElement>(null);
  useTerminalPointerGlow(rootRef);

  const displayName = user ? formatRobinhoodUserDisplayName(user) || null : null;

  return (
    <div
      ref={rootRef}
      className="terminal-shell terminal-entrance relative min-h-dvh overflow-x-hidden"
      style={{
        ["--terminal-pointer-x" as string]: TERMINAL_POINTER_GLOW_DEFAULT.x,
        ["--terminal-pointer-y" as string]: TERMINAL_POINTER_GLOW_DEFAULT.y,
      }}
    >
      <TerminalSignInBackdrop />

      <div className="terminal-entrance-frame relative z-10 flex min-h-dvh flex-col">
        <header className="flex h-14 w-full items-center justify-between gap-3 sm:h-16">
          <div className="flex items-center gap-3">
            <BrandMark size="large" className="size-9 sm:size-10" />
            <span className="text-[16px] font-semibold tracking-tight text-[var(--terminal-text)] sm:text-[18px]">
              Redmont Market Access
            </span>
          </div>
          <button
            type="button"
            onClick={toggle}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-muted)] transition-colors hover:text-[var(--terminal-text)]"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </header>

        <main className="flex flex-1 flex-col justify-center py-6 sm:py-10 lg:py-14">
          <div className="terminal-entrance-hero">
            {variant !== "landing" ? (
              <StatusHero
                variant={variant}
                message={message}
                onRetry={onRetry}
                isSignedIn={Boolean(user)}
              />
            ) : user && displayName ? (
              <SignedInContinue displayName={displayName} destination={destination} />
            ) : (
              <SignedOutHero
                destination={destination}
                errorMessage={errorMessage}
              />
            )}
          </div>
        </main>

      </div>
    </div>
  );
}

function StatusHero({
  variant,
  message,
  onRetry,
  isSignedIn,
}: {
  variant: "maintenance" | "not-found" | "error";
  message?: string;
  onRetry?: () => void;
  isSignedIn: boolean;
}) {
  const copy = {
    maintenance: {
      eyebrow: "TEMPORARILY UNAVAILABLE",
      title: "We’ll be back soon.",
      description: message || "Redmont Market Access is temporarily unavailable. Please check back shortly.",
      action: "Check again",
    },
    "not-found": {
      eyebrow: "PAGE NOT FOUND · 404",
      title: "That page isn’t here.",
      description: "The link may be out of date, or the address may have been entered incorrectly.",
      action: "Return to Redmont Market Access",
    },
    error: {
      eyebrow: "SOMETHING WENT WRONG",
      title: "We hit a snag.",
      description: "This page couldn’t load as expected. Please try again.",
      action: "Try again",
    },
  }[variant];

  return (
    <>
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--terminal-muted)]">
        {copy.eyebrow}
      </p>
      <h1 className="mt-3 text-[2.125rem] font-medium leading-[1.08] tracking-tight text-[var(--terminal-text)] sm:text-[2.75rem] lg:text-[3.25rem]">
        {copy.title}
      </h1>
      <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--terminal-muted)] sm:text-[16px]">
        {copy.description}
      </p>

      {variant === "maintenance" ? (
        <div className="mt-8 w-full max-w-sm space-y-3">
          {!isSignedIn ? (
            <DiscordSignInButton
              redirectTo="/terminal"
              label="Staff sign in"
              className="terminal-entrance-cta min-h-11"
            />
          ) : null}
          <a
            href={RMA_DISCORD_INVITE}
            target="_blank"
            rel="noopener noreferrer"
            className="terminal-entrance-cta inline-flex min-h-11 w-full items-center justify-center gap-2.5 rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--terminal-text)] shadow-sm transition-colors hover:bg-[var(--terminal-surface-2)]"
          >
            <DiscordIcon className="size-4 shrink-0 text-[#5865F2]" />
            Join Discord for updates
          </a>
          <p className="text-center text-[12px] leading-relaxed text-[var(--terminal-muted)]">
            Maintenance updates and service announcements will be posted in the RMA Discord.
          </p>
        </div>
      ) : null}

      {variant === "not-found" ? (
        <Link
          to="/terminal"
          className={cn(
            "terminal-entrance-cta mt-8 inline-flex min-h-11 w-full max-w-sm items-center justify-center rounded-md px-5 py-2.5 text-[14px] font-medium",
            "bg-[var(--terminal-green-fill)] text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-95",
          )}
        >
          {copy.action}
        </Link>
      ) : variant === "error" ? (
        <button
          type="button"
          onClick={onRetry ?? (() => window.location.reload())}
          className={cn(
            "terminal-entrance-cta mt-8 inline-flex min-h-11 w-full max-w-sm items-center justify-center rounded-md px-5 py-2.5 text-[14px] font-medium",
            "bg-[var(--terminal-green-fill)] text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-95",
          )}
        >
          {copy.action}
        </button>
      ) : null}
    </>
  );
}

function SignedOutHero({
  destination,
  errorMessage,
}: {
  destination: string;
  errorMessage?: string;
}) {
  return (
    <>
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--terminal-muted)]">
        REDMONT MARKET ACCESS
      </p>
      <h1 className="mt-3 text-[2.125rem] font-medium leading-[1.08] tracking-tight text-[var(--terminal-text)] sm:text-[2.75rem] lg:text-[3.25rem]">
        Invest in Redmont.
      </h1>
      <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--terminal-muted)] sm:text-[16px]">
        A focused brokerage workspace for markets, portfolios, and orders.
      </p>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-6 rounded-md border border-[var(--terminal-red)]/40 bg-[var(--terminal-red)]/10 px-3 py-2 text-[13px] text-[var(--terminal-red)]"
        >
          {errorMessage}
        </p>
      ) : null}

      <div className="mt-8 w-full max-w-sm">
        <DiscordSignInButton
          redirectTo={destination}
          label="Continue with Discord"
          className="terminal-entrance-cta min-h-11"
        />
      </div>

    </>
  );
}

function SignedInContinue({
  displayName,
  destination,
}: {
  displayName: string;
  destination: string;
}) {
  return (
    <>
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--terminal-muted)]">
        REDMONT MARKET ACCESS
      </p>
      <h1 className="mt-3 text-[2.125rem] font-medium leading-[1.08] tracking-tight text-[var(--terminal-text)] sm:text-[2.75rem] lg:text-[3.25rem]">
        Welcome back, {displayName}.
      </h1>
      <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--terminal-muted)] sm:text-[16px]">
        Continue to your Redmont Market Access workspace.
      </p>
      <Link
        to={destination}
        className={cn(
          "terminal-entrance-cta mt-8 inline-flex min-h-11 w-full max-w-sm items-center justify-center rounded-md px-5 py-2.5 text-[14px] font-medium",
          "bg-[var(--terminal-green-fill)] text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-95",
        )}
      >
        Continue to Redmont Market Access
      </Link>
    </>
  );
}

function TerminalSignInBackdrop() {
  return (
    <div className="terminal-entrance-backdrop pointer-events-none absolute inset-0" aria-hidden>
      <div className="terminal-entrance-ambient absolute inset-0" />
      <div className="terminal-entrance-pointer-glow absolute inset-0" />
      <div className="terminal-entrance-grid absolute inset-0" />

      <svg
        className="terminal-entrance-graph absolute inset-x-0 bottom-0 h-[48%] w-[118%] max-w-none -translate-x-[6%] sm:h-[52%] sm:w-[112%] sm:-translate-x-[4%] lg:h-[56%]"
        viewBox="0 0 1480 420"
        preserveAspectRatio="none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="terminal-entrance-fill" x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--terminal-green)"
              stopOpacity="0.28"
            />
            <stop
              offset="45%"
              stopColor="var(--terminal-green)"
              stopOpacity="0.1"
            />
            <stop offset="100%" stopColor="var(--terminal-bg)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="terminal-entrance-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--terminal-green)" stopOpacity="0.15" />
            <stop offset="10%" stopColor="var(--terminal-green)" stopOpacity="0.75" />
            <stop offset="90%" stopColor="var(--terminal-green)" stopOpacity="0.85" />
            <stop offset="100%" stopColor="var(--terminal-green)" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <path d={MARKET_AREA_PATH} fill="url(#terminal-entrance-fill)" />
        <path
          className="terminal-entrance-graph-line"
          d={MARKET_LINE_PATH}
          stroke="url(#terminal-entrance-stroke)"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="terminal-entrance-graph-fade absolute inset-x-0 bottom-0 h-[55%]" />
    </div>
  );
}
