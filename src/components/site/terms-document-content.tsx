import type { ReactNode } from "react";
import {
  TERMS_DOCUMENT_CONTENT,
  TERMS_DOCUMENT_EFFECTIVE_DATE,
  TERMS_DOCUMENT_LAW_NOTICE,
  TERMS_DOCUMENT_TITLE,
  TERMS_DOCUMENT_VERSION_LABEL,
} from "@/lib/legal/terms-document";

const agreementBlocks = TERMS_DOCUMENT_CONTENT.trim().split(/\n(?=\d{1,2}\. [^\n]+\n)/);
const introduction = agreementBlocks[0] ?? "";
const agreementSections = agreementBlocks.slice(1).map((block, index) => {
  const newlineIndex = block.indexOf("\n");
  const heading = block.slice(0, newlineIndex).trim();
  const paragraphs = block
    .slice(newlineIndex + 1)
    .trim()
    .split(/\n\s*\n/);

  return { id: `section-${index + 1}`, heading, paragraphs };
});

function renderLinkedText(text: string): ReactNode[] {
  const matches = [...text.matchAll(/https:\/\/[^\s]+/g)];
  if (matches.length === 0) return [text];

  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const [index, match] of matches.entries()) {
    const matchText = match[0];
    const start = match.index ?? cursor;
    let url = matchText;
    let trailingPunctuation = "";
    while (/[.,;:!?)]/.test(url.slice(-1))) {
      const lastCharacter = url.slice(-1);
      trailingPunctuation = lastCharacter + trailingPunctuation;
      url = url.slice(0, -1);
    }

    parts.push(text.slice(cursor, start));
    parts.push(
      <a
        key={`agreement-link-${index}`}
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-[var(--terminal-green)] underline decoration-current/50 underline-offset-4 transition-opacity hover:opacity-75"
      >
        {url}
      </a>,
    );
    if (trailingPunctuation) parts.push(trailingPunctuation);
    cursor = start + matchText.length;
  }

  parts.push(text.slice(cursor));
  return parts;
}

export function TermsDocumentContent() {
  return (
    <>
      <header className="border-b border-[var(--terminal-border)] pb-7 sm:pb-9">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
          Redmont Market Access
        </p>
        <h1 className="mt-3 text-[30px] font-medium leading-tight tracking-tight text-[var(--terminal-text)] sm:text-[42px]">
          {TERMS_DOCUMENT_TITLE}
        </h1>
        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-6 text-[var(--terminal-muted)]">
          <p>{TERMS_DOCUMENT_EFFECTIVE_DATE}</p>
          <span>
            Document version {TERMS_DOCUMENT_VERSION_LABEL}
          </span>
        </div>
        <div className="mt-1 text-[13px] leading-6 text-[var(--terminal-muted)]">
          <p>{TERMS_DOCUMENT_LAW_NOTICE}</p>
        </div>
      </header>

      <article className="pt-7 text-[15px] leading-7 text-[var(--terminal-text)] sm:pt-9">
        <p className="mb-8 text-[16px] leading-7 text-[var(--terminal-muted)]">
          {renderLinkedText(introduction)}
        </p>

        {agreementSections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            className="border-b border-[var(--terminal-border)] py-7 last:border-b-0 sm:py-8"
          >
            <h2 className="mb-4 text-[20px] font-medium leading-snug tracking-tight text-[var(--terminal-text)] sm:text-[22px]">
              {section.heading}
            </h2>
            <div className="space-y-4 text-[15px] leading-7 text-[var(--terminal-muted)]">
              {section.paragraphs.map((paragraph, paragraphIndex) => (
                <p key={`${section.id}-paragraph-${paragraphIndex}`}>
                  {renderLinkedText(paragraph)}
                </p>
              ))}
            </div>
          </section>
        ))}
      </article>
    </>
  );
}
