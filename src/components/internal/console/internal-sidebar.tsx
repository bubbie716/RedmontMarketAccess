import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/branding/brand-mark";
import { InternalNavLinks } from "@/components/internal/console/internal-nav";

export function InternalSidebar() {
  return (
    <aside className="internal-sidebar flex h-full w-[13.5rem] shrink-0 flex-col border-r border-border/80 bg-surface-1/40">
      <div className="border-b border-border/60 px-3 py-3">
        <Link to="/internal/terminal/system" className="flex items-center gap-2">
          <BrandMark size="small" />
          <span className="font-medium text-[13px] tracking-tight text-foreground">Redmont Market Access</span>
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--terminal-green)]/80">Ops</span>
        </Link>
        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/70">
          Operations console
        </p>
      </div>
      <InternalNavLinks idPrefix="sidebar" />
      <div className="shrink-0 border-t border-border/60 p-2">
        <Link to="/terminal" className="block rounded px-3 py-2 text-[12px] text-muted-foreground hover:bg-surface-2/60 hover:text-foreground">
          Back to Redmont Market Access
        </Link>
      </div>
    </aside>
  );
}
