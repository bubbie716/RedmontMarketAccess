import { createFileRoute, Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/branding/brand-mark";
import { TermsDocumentContent } from "@/components/site/terms-document-content";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service and Privacy Notice — Redmont Market Access" },
      {
        name: "description",
        content: "Redmont Market Access LLC Terms of Service and Privacy Notice.",
      },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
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

        <main className="mx-auto w-full max-w-[960px] flex-1 pb-16 pt-10 sm:pt-14">
          <TermsDocumentContent />
        </main>
      </div>
    </div>
  );
}
