import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/branding/brand-mark";

export function ComingSoonPage({ title }: { title: string }) {
  return (
    <div className="terminal-shell min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-[1400px] flex-col px-5 sm:px-8">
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

        <main className="flex flex-1 flex-col justify-center pb-20">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
            Redmont Market Access
          </p>
          <h1 className="mt-3 text-[32px] font-medium tracking-tight text-[var(--terminal-text)] sm:text-[40px]">
            {title}
          </h1>
          <p className="mt-3 text-[16px] text-[var(--terminal-muted)]">Coming soon.</p>
          <Link
            to="/"
            className="mt-8 inline-flex w-fit items-center text-[13px] font-medium text-[var(--terminal-green)] transition-opacity hover:opacity-75"
          >
            Return to Redmont Market Access
          </Link>
        </main>
      </div>
    </div>
  );
}
