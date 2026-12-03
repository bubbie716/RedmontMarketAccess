import { useState, type ReactNode } from "react";

const INLINE_MARKUP =
  /(\*\*\*(.+?)\*\*\*|___(.+?)___|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\|\|(.+?)\|\||`([^`\n]+)`|(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)|(?<!_)_(?!_)(.+?)(?<!_)_(?!_)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+))/g;

function DiscordSpoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={revealed}
      aria-label={revealed ? "Hide spoiler" : "Reveal spoiler"}
      onClick={() => setRevealed((value) => !value)}
      className={`rounded px-1 text-left transition-colors ${
        revealed
          ? "bg-[var(--terminal-text)]/10"
          : "bg-[var(--terminal-text)]/15 text-[var(--terminal-muted)] hover:bg-[var(--terminal-text)]/25"
      }`}
    >
      {revealed ? children : <span aria-hidden="true">Spoiler</span>}
    </button>
  );
}

function renderInline(source: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let matchIndex = 0;

  for (const match of source.matchAll(INLINE_MARKUP)) {
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(source.slice(lastIndex, index));
    const key = `${keyPrefix}-${matchIndex++}`;
    const token = match[0];

    if (token.startsWith("***")) {
      nodes.push(
        <strong key={key}>
          <em>{renderInline(match[2] ?? "", key)}</em>
        </strong>,
      );
    } else if (token.startsWith("___")) {
      nodes.push(
        <u key={key}>
          <em>{renderInline(match[3] ?? "", key)}</em>
        </u>,
      );
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(match[4] ?? "", key)}</strong>);
    } else if (token.startsWith("__")) {
      nodes.push(<u key={key}>{renderInline(match[5] ?? "", key)}</u>);
    } else if (token.startsWith("~~")) {
      nodes.push(<s key={key}>{renderInline(match[6] ?? "", key)}</s>);
    } else if (token.startsWith("||")) {
      nodes.push(<DiscordSpoiler key={key}>{renderInline(match[7] ?? "", key)}</DiscordSpoiler>);
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-[var(--terminal-surface-2)] px-1.5 py-0.5 font-mono text-[0.9em]"
        >
          {match[8]}
        </code>,
      );
    } else if (token.startsWith("*") || token.startsWith("_")) {
      nodes.push(<em key={key}>{renderInline(match[9] ?? match[10] ?? "", key)}</em>);
    } else if (token.startsWith("[")) {
      const href = match[12] ?? "";
      nodes.push(
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4 hover:opacity-75"
        >
          {renderInline(match[11] ?? "", key)}
        </a>,
      );
    } else {
      const href = token.replace(/[.,!?;:]$/, "");
      const trailing = token.slice(href.length);
      nodes.push(
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4 hover:opacity-75"
        >
          {href}
        </a>,
      );
      if (trailing) nodes.push(trailing);
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < source.length) nodes.push(source.slice(lastIndex));
  return nodes;
}

function isListStart(line: string): boolean {
  return /^\s*(?:[-*+]\s+|\d+\.\s+)/.test(line);
}

function isSmallTextStart(line: string): boolean {
  return /^\s*-#\s+\S/.test(line);
}

function isSpecialStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    /^\s*```/.test(line) ||
    /^#{1,3}\s+/.test(line) ||
    /^>\s?/.test(line) ||
    isSmallTextStart(line) ||
    isListStart(line)
  );
}

export function DiscordAnnouncementContent({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockKey = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const key = `announcement-block-${blockKey++}`;
    if (!line.trim()) {
      index++;
      continue;
    }

    if (/^\s*```/.test(line)) {
      const language = line.trim().slice(3).trim();
      const code: string[] = [];
      index++;
      while (index < lines.length && !/^\s*```/.test(lines[index] ?? "")) {
        code.push(lines[index] ?? "");
        index++;
      }
      if (index < lines.length) index++;
      blocks.push(
        <pre
          key={key}
          className="overflow-x-auto rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface-2)] p-4 font-mono text-sm leading-6"
        >
          {language ? <span className="sr-only">{language}: </span> : null}
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (/^>>>\s?/.test(line)) {
      const quotedText = [line.replace(/^>>>\s?/, ""), ...lines.slice(index + 1)].join("\n");
      blocks.push(
        <blockquote
          key={key}
          className="border-l-2 border-[var(--terminal-green)]/60 pl-4 text-[var(--terminal-muted)]"
        >
          <DiscordAnnouncementContent text={quotedText} />
        </blockquote>,
      );
      break;
    }

    if (isSmallTextStart(line)) {
      const smallTextLines: string[] = [];
      while (index < lines.length && isSmallTextStart(lines[index] ?? "")) {
        smallTextLines.push((lines[index] ?? "").replace(/^\s*-#\s+/, ""));
        index++;
      }
      blocks.push(
        <p key={key} className="text-sm leading-6 text-[var(--terminal-muted)]">
          {smallTextLines.map((smallTextLine, lineIndex) => (
            <span key={`${key}-small-${lineIndex}`}>
              {lineIndex ? <br /> : null}
              {renderInline(smallTextLine, `${key}-small-${lineIndex}`)}
            </span>
          ))}
        </p>,
      );
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const HeadingTag = heading[1]?.length === 1 ? "h2" : heading[1]?.length === 2 ? "h3" : "h4";
      blocks.push(
        <HeadingTag
          key={key}
          className="text-lg font-semibold leading-snug text-[var(--terminal-text)]"
        >
          {renderInline(heading[2] ?? "", key)}
        </HeadingTag>,
      );
      index++;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] ?? "")) {
        quote.push((lines[index] ?? "").replace(/^>\s?/, ""));
        index++;
      }
      blocks.push(
        <blockquote
          key={key}
          className="border-l-2 border-[var(--terminal-green)]/60 pl-4 text-[var(--terminal-muted)]"
        >
          {quote.map((quoteLine, lineIndex) => (
            <span key={`${key}-quote-${lineIndex}`}>
              {lineIndex ? <br /> : null}
              {renderInline(quoteLine, `${key}-quote-${lineIndex}`)}
            </span>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (isListStart(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (index < lines.length && isListStart(lines[index] ?? "")) {
        items.push((lines[index] ?? "").replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, ""));
        index++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={key} className={`space-y-1 pl-6 ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.map((item, itemIndex) => (
            <li key={`${key}-item-${itemIndex}`}>
              {renderInline(item, `${key}-item-${itemIndex}`)}
            </li>
          ))}
        </ListTag>,
      );
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && (lines[index] ?? "").trim() && !isSpecialStart(lines, index)) {
      paragraph.push(lines[index] ?? "");
      index++;
    }
    if (!paragraph.length) {
      paragraph.push(line);
      index++;
    }
    blocks.push(
      <p key={key} className="whitespace-pre-wrap leading-7">
        {paragraph.map((paragraphLine, lineIndex) => (
          <span key={`${key}-line-${lineIndex}`}>
            {lineIndex ? <br /> : null}
            {renderInline(paragraphLine, `${key}-line-${lineIndex}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="space-y-4 break-words text-[var(--terminal-text)]">{blocks}</div>;
}
