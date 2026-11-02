"use client";

import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/branding/brand-mark";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { InternalNavLinks } from "@/components/internal/console/internal-nav";
import { useInternalShell } from "@/components/internal/console/internal-shell-context";

export function InternalMobileNav() {
  const { mobileNavOpen, setMobileNavOpen } = useInternalShell();

  return (
    <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
      <SheetContent
        side="left"
        className="internal-mobile-nav flex w-[min(20rem,88vw)] flex-col gap-0 overflow-hidden p-0 sm:max-w-sm"
        aria-describedby="robinhood-internal-nav-desc"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-4 py-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-left">
            <Link to="/internal/terminal/system" onClick={() => setMobileNavOpen(false)} className="flex items-center gap-2">
              <BrandMark size="small" />
              <span>Redmont Market Access</span>
              <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--terminal-green)]/80">Ops</span>
            </Link>
          </SheetTitle>
          <SheetDescription id="robinhood-internal-nav-desc" className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/70">
            Operations console
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          <InternalNavLinks idPrefix="mobile" onNavigate={() => setMobileNavOpen(false)} />
        </div>
        <div className="shrink-0 border-t border-border/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <Link to="/terminal" onClick={() => setMobileNavOpen(false)} className="block min-h-11 rounded px-3 py-3 text-[13px] text-muted-foreground hover:bg-surface-2/60 hover:text-foreground">
            Back to Redmont Market Access
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
