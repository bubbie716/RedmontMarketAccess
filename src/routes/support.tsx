import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, BookOpenText, MessageCircle } from "lucide-react";
import { BrandMark } from "@/components/branding/brand-mark";

const RMA_SUPPORT_URL = "https://discord.gg/8pbcwDqbt4";
const TSE_DISCORD_URL = "https://discord.gg/9DqZDPejMk";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Support — Redmont Market Access" },
      {
        name: "description",
        content: "Find RMA account support and TSE market information.",
      },
    ],
  }),
  component: SupportPage,
});

function SupportPage() {
  return (
    <div className="terminal-shell min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1400px] flex-col px-5 sm:px-8">
        <header className="flex h-16 shrink-0 items-center">
          <Link
            to="/"
            className="inline-flex items-center gap-3 rounded-md text-[16px] font-semibold tracking-tight text-[var(--terminal-text)] sm:text-[18px]"
            aria-label="Redmont Market Access home"
          >
            <BrandMark size="large" className="size-9 sm:size-10" />
            <span>Redmont Market Access</span>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1040px] flex-1 pb-16 pt-12 sm:pt-20">
          <div className="max-w-[680px]">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
              Help &amp; information
            </p>
            <h1 className="mt-3 text-[34px] font-medium tracking-tight text-[var(--terminal-text)] sm:text-[44px]">
              Find the right place.
            </h1>
            <p className="mt-3 max-w-[560px] text-[15px] leading-6 text-[var(--terminal-muted)] sm:text-[16px]">
              Choose RMA for account support, or TSE for market documents and issuer updates.
            </p>
          </div>

          <div className="mt-9 grid gap-4 md:grid-cols-2 md:gap-5">
            <section className="flex min-h-[280px] flex-col rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-6 sm:p-7">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--terminal-green-fill)]/15 text-[var(--terminal-green)]">
                <MessageCircle aria-hidden="true" size={20} strokeWidth={1.8} />
              </div>
              <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--terminal-muted)]">
                Redmont Market Access
              </p>
              <h2 className="mt-2 text-[21px] font-medium tracking-tight text-[var(--terminal-text)]">
                Account support
              </h2>
              <p className="mt-2 text-[14px] leading-6 text-[var(--terminal-muted)]">
                Get help with your account, withdrawals, or a complaint.
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-3 pt-7">
                <a
                  href={RMA_SUPPORT_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--terminal-green-fill)] px-5 text-[13px] font-medium text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-80"
                >
                  Open RMA Discord
                  <ArrowUpRight aria-hidden="true" size={15} />
                </a>
                <span className="rounded-full border border-[var(--terminal-border)] px-3 py-1.5 font-mono text-[11px] text-[var(--terminal-muted)]">
                  #support
                </span>
              </div>
            </section>

            <section className="flex min-h-[280px] flex-col rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-6 sm:p-7">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--terminal-surface-2)] text-[var(--terminal-text)]">
                <BookOpenText aria-hidden="true" size={20} strokeWidth={1.8} />
              </div>
              <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--terminal-muted)]">
                TSE
              </p>
              <h2 className="mt-2 text-[21px] font-medium tracking-tight text-[var(--terminal-text)]">
                Market information
              </h2>
              <p className="mt-2 text-[14px] leading-6 text-[var(--terminal-muted)]">
                Find prospectuses and updates from TSE or issuers.
              </p>
              <div className="mt-auto pt-7">
                <a
                  href={TSE_DISCORD_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--terminal-border)] px-5 text-[13px] font-medium text-[var(--terminal-text)] transition-colors hover:bg-[var(--terminal-surface-2)]"
                >
                  Open TSE Discord
                  <ArrowUpRight aria-hidden="true" size={15} />
                </a>
              </div>
              <p className="mt-5 border-t border-[var(--terminal-border)] pt-4 text-[12px] leading-5 text-[var(--terminal-muted)]">
                RMA is not affiliated with TSE and does not monitor its Discord. Please check that server directly for updates.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
