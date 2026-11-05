import {
  Skeleton,
  SkeletonHeading,
  SkeletonRegion,
  SkeletonStatCard,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function PageHeading({
  title = "w-44",
  description = "w-64",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div>
      <Skeleton className={cn("h-7 max-w-full rounded-md", title)} />
      <Skeleton className={cn("mt-2 h-3 max-w-full rounded", description)} />
    </div>
  );
}

function SectionHeading({ width = "w-28" }: { width?: string }) {
  return <Skeleton className={cn("h-4 rounded", width)} />;
}

function SkeletonListRows({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-[var(--terminal-border)]", className)} aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex min-h-[68px] items-center gap-3 py-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn("h-3.5 rounded", index % 2 ? "w-28" : "w-36")} />
            <Skeleton className={cn("h-2.5 rounded", index % 2 ? "w-40" : "w-32")} />
          </div>
          <Skeleton className="h-3.5 w-16 shrink-0 rounded" />
        </div>
      ))}
    </div>
  );
}

function SkeletonHomePortfolioCard() {
  return (
    <div className="min-h-[122px] rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-4 py-3" aria-hidden>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-32 rounded" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-2.5 w-20 rounded" />
          <Skeleton className="h-5 w-28 rounded" />
          <Skeleton className="h-2.5 w-16 rounded" />
        </div>
        <div className="space-y-1.5 text-right">
          <Skeleton className="ml-auto h-2.5 w-20 rounded" />
          <Skeleton className="ml-auto h-4 w-20 rounded" />
        </div>
      </div>
    </div>
  );
}

function SkeletonCreatePortfolioCard() {
  return (
    <div className="flex min-h-[122px] flex-col items-center justify-center gap-2 rounded-lg border border-[var(--terminal-green)]/20 bg-[var(--terminal-green)]/[0.04]" aria-hidden>
      <Skeleton className="size-10 rounded-full" />
      <Skeleton className="h-3 w-32 rounded" />
    </div>
  );
}

function SkeletonMarketMiniList() {
  return (
    <div className="divide-y divide-[var(--terminal-border)]" aria-hidden>
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex min-h-[58px] items-center gap-4 py-2.5">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-16 rounded" />
            <Skeleton className="h-2.5 w-36 max-w-full rounded" />
          </div>
          <Skeleton className="h-3.5 w-14 shrink-0 rounded" />
          <Skeleton className="hidden h-5 w-14 shrink-0 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

/** Mirrors the home greeting, actions, portfolios, watchlist, and activity sections. */
export function SkeletonHomePage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("min-w-0 space-y-10 overflow-x-clip", className)} label="Loading home">
      <section className="flex flex-wrap items-start justify-between gap-4" aria-hidden>
        <div className="space-y-2">
          <Skeleton className="h-2.5 w-12 rounded" />
          <Skeleton className="h-8 w-60 max-w-[75vw] rounded-md" />
          <Skeleton className="mt-3 h-3 w-40 rounded" />
        </div>
        <div className="space-y-2 text-right">
          <Skeleton className="ml-auto h-2.5 w-24 rounded" />
          <Skeleton className="ml-auto h-7 w-36 rounded-md" />
          <Skeleton className="ml-auto h-3 w-24 rounded" />
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2" aria-hidden>
        <Skeleton className="h-11 w-[78px] rounded-full" />
        <Skeleton className="h-11 w-[92px] rounded-full" />
        <Skeleton className="h-11 w-[104px] rounded-full" />
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <SectionHeading width="w-24" />
        </div>
        <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SkeletonHomePortfolioCard />
          <SkeletonHomePortfolioCard />
          <SkeletonCreatePortfolioCard />
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <SectionHeading width="w-20" />
            <Skeleton className="h-3 w-14 rounded" />
          </div>
          <SkeletonListRows count={3} />
        </section>
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <SectionHeading width="w-28" />
            <Skeleton className="h-3 w-14 rounded" />
          </div>
          <div className="rounded-lg border border-[var(--terminal-border)] px-4">
            <SkeletonListRows count={3} />
          </div>
          <div className="mt-6 flex items-center justify-between">
            <SectionHeading width="w-36" />
            <Skeleton className="h-3 w-14 rounded" />
          </div>
          <div className="mt-3 rounded-lg border border-dashed border-[var(--terminal-border)] px-4 py-5">
            <Skeleton className="h-3 w-44 max-w-full rounded" />
          </div>
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <SectionHeading width="w-32" />
          <Skeleton className="h-3 w-14 rounded" />
        </div>
        <div className="grid gap-8 lg:grid-cols-2">
          <SkeletonMarketMiniList />
          <SkeletonMarketMiniList />
        </div>
      </section>
    </SkeletonRegion>
  );
}

function SkeletonMarketRows({ count = 7 }: { count?: number }) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block" aria-hidden>
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[minmax(86px,1fr)_minmax(150px,2fr)_minmax(72px,1fr)_minmax(90px,1.25fr)_minmax(54px,.8fr)_64px_76px] items-center gap-3 border-b border-[var(--terminal-border)] px-3 py-3">
            {["w-14", "w-20", "ml-auto w-12", "ml-auto w-12", "ml-auto w-12", "ml-auto w-10", "w-12"].map((width, index) => (
              <Skeleton key={index} className={cn("h-2.5 rounded", width)} />
            ))}
          </div>
          {Array.from({ length: count }).map((_, index) => (
            <div key={index} className="grid min-h-[58px] grid-cols-[minmax(86px,1fr)_minmax(150px,2fr)_minmax(72px,1fr)_minmax(90px,1.25fr)_minmax(54px,.8fr)_64px_76px] items-center gap-3 border-b border-[var(--terminal-border)] px-3">
              <Skeleton className="h-3.5 w-12 rounded" />
              <Skeleton className={cn("h-3 w-32 max-w-full rounded", index % 2 ? "w-24" : "w-36")} />
              <Skeleton className="ml-auto h-3.5 w-14 rounded" />
              <Skeleton className="ml-auto h-3 w-16 rounded" />
              <Skeleton className="ml-auto h-3 w-9 rounded" />
              <Skeleton className="ml-auto h-5 w-12 rounded" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[var(--terminal-border)] md:hidden" aria-hidden>
        {Array.from({ length: count }).map((_, index) => (
          <div key={index} className="flex min-h-[68px] items-center gap-2 py-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-3.5 w-12 rounded" />
                <Skeleton className="h-4 w-12 rounded-full" />
              </div>
              <Skeleton className="h-2.5 w-32 max-w-full rounded" />
            </div>
            <Skeleton className="h-6 w-14 shrink-0 rounded" />
            <div className="w-[76px] shrink-0 space-y-2 text-right">
              <Skeleton className="ml-auto h-3.5 w-14 rounded" />
              <Skeleton className="ml-auto h-2.5 w-16 rounded" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** Mirrors the Markets heading, asset switch, search/filter controls, and securities list. */
export function SkeletonMarketsDashboard({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-5", className)} label="Loading markets">
      <PageHeading title="w-36" description="w-72" />

      <div className="inline-flex gap-1 rounded-md bg-[var(--terminal-surface)] p-1" aria-hidden>
        <Skeleton className="h-11 w-[72px] rounded-full" />
        <Skeleton className="h-11 w-[72px] rounded-full opacity-55" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center" aria-hidden>
        <Skeleton className="h-11 w-full rounded-md sm:max-w-sm" />
        <div className="flex min-h-12 max-w-full items-center gap-2 overflow-hidden rounded-md bg-[var(--terminal-surface)] p-1">
          {["w-12", "w-16", "w-14", "w-16", "w-14"].map((width, index) => (
            <Skeleton key={index} className={cn("h-9 shrink-0 rounded-full", width, index === 0 && "opacity-100", index !== 0 && "opacity-55")} />
          ))}
        </div>
      </div>

      <SkeletonMarketRows />
    </SkeletonRegion>
  );
}

/** Mirrors the portfolio overview chart, summary cards, and holdings table. */
export function SkeletonPortfolioPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-8", className)} label="Loading portfolio">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between" aria-hidden>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Skeleton className="h-7 w-44 max-w-[65vw] rounded-md" />
          <Skeleton className="size-5 rounded" />
        </div>
        <div className="flex shrink-0 gap-2">
          <Skeleton className="h-11 w-24 rounded-md" />
          <Skeleton className="size-11 rounded-md" />
        </div>
      </div>

      <section className="min-w-0 space-y-4" aria-hidden>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-9 w-44 rounded-md" />
            <Skeleton className="h-3 w-32 rounded" />
          </div>
          <div className="flex gap-0.5">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className={cn("h-11 w-11 rounded-md", index === 0 && "opacity-100", index !== 0 && "opacity-50")} />
            ))}
          </div>
        </div>
        <PortfolioLineSkeleton />
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <SummarySkeleton key={index} />
        ))}
      </div>
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <SummarySkeleton />
        <SummarySkeleton />
      </div>

      <section>
        <SectionHeading width="w-20" />
        <SkeletonHoldingRows />
      </section>

      <section aria-hidden>
        <SectionHeading width="w-24" />
        <Skeleton className="mt-2 h-3 w-80 max-w-full rounded" />
        <div className="mt-3 space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index}>
              <div className="mb-1 flex items-center justify-between gap-3">
                <Skeleton className={cn("h-3 w-20 rounded", index % 2 && "w-24")} />
                <Skeleton className="h-3 w-10 rounded" />
              </div>
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      </section>

      <div className="space-y-4">
        {["w-16", "w-20"].map((width, index) => (
          <div key={index} className="flex min-h-11 items-center justify-between border-t border-[var(--terminal-border)] pt-4" aria-hidden>
            <Skeleton className={cn("h-4 rounded", width)} />
            <Skeleton className="size-4 rounded" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

function PortfolioLineSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("relative h-[220px] overflow-hidden sm:h-[260px]", className)} aria-hidden>
      {["top-0", "top-1/3", "top-2/3", "bottom-0"].map((position, index) => (
        <div key={index} className={cn("absolute inset-x-0 border-t border-[var(--terminal-border)]/70", position)} />
      ))}
      <svg className="absolute inset-0 size-full" viewBox="0 0 1000 260" preserveAspectRatio="none">
        <path
          d="M0 198 C85 183 103 123 190 139 S295 191 385 141 S485 89 570 110 S678 156 755 99 S888 85 1000 38 L1000 260 L0 260 Z"
          fill="var(--terminal-green)"
          fillOpacity="0.035"
        />
        <path
          d="M0 198 C85 183 103 123 190 139 S295 191 385 141 S485 89 570 110 S678 156 755 99 S888 85 1000 38"
          fill="none"
          stroke="var(--terminal-border)"
          strokeWidth="4"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] px-4 py-3" aria-hidden>
      <Skeleton className="h-2.5 w-20 rounded" />
      <Skeleton className="mt-3 h-5 w-28 rounded" />
    </div>
  );
}

function SkeletonHoldingRows({ count = 5 }: { count?: number }) {
  return (
    <>
      <div className="mt-4 hidden overflow-x-auto md:block" aria-hidden>
        <div className="min-w-[800px]">
          <div className="grid grid-cols-[minmax(110px,1.6fr)_repeat(7,minmax(70px,1fr))] gap-3 border-b border-[var(--terminal-border)] px-3 py-3">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className={cn("h-2.5 rounded", index ? "ml-auto w-12" : "w-14")} />
            ))}
          </div>
          {Array.from({ length: count }).map((_, row) => (
            <div key={row} className="grid min-h-[58px] grid-cols-[minmax(110px,1.6fr)_repeat(7,minmax(70px,1fr))] items-center gap-3 border-b border-[var(--terminal-border)] px-3">
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-12 rounded" />
                <Skeleton className="h-2.5 w-24 rounded" />
              </div>
              {Array.from({ length: 7 }).map((_, cell) => (
                <Skeleton key={cell} className={cn("ml-auto h-3 w-12 rounded", cell === 0 && "w-8", cell === 4 && "w-16")} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 divide-y divide-[var(--terminal-border)] md:hidden" aria-hidden>
        {Array.from({ length: count }).map((_, index) => (
          <div key={index} className="flex min-h-[62px] items-center justify-between gap-3 py-3">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-12 rounded" />
              <Skeleton className="h-2.5 w-24 rounded" />
            </div>
            <div className="space-y-2 text-right">
              <Skeleton className="ml-auto h-3.5 w-16 rounded" />
              <Skeleton className="ml-auto h-2.5 w-20 rounded" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** Mirrors the watchlist search field and unboxed security rows. */
export function SkeletonWatchlistPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6", className)} label="Loading watchlist">
      <PageHeading title="w-36" description="w-80" />
      <Skeleton className="h-11 w-full max-w-md rounded-md" />
      <div className="divide-y divide-[var(--terminal-border)]" aria-hidden>
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex min-h-[68px] items-center gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-3.5 w-12 rounded" />
                <Skeleton className="h-4 w-14 rounded-full" />
              </div>
              <Skeleton className="h-2.5 w-36 max-w-full rounded" />
            </div>
            <Skeleton className="h-6 w-14 shrink-0 rounded" />
            <div className="w-[88px] shrink-0 space-y-2 text-right">
              <Skeleton className="ml-auto h-3.5 w-16 rounded" />
              <Skeleton className="ml-auto h-2.5 w-20 rounded" />
            </div>
            <Skeleton className="hidden h-10 w-14 shrink-0 rounded-md sm:block" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Mirrors the Activity header, portfolio selector, tabs, filters, and order list. */
export function SkeletonActivityPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6", className)} label="Loading activity">
      <div className="flex flex-wrap items-start justify-between gap-4" aria-hidden>
        <div className="space-y-2">
          <Skeleton className="h-7 w-36 rounded-md" />
          <Skeleton className="h-3 w-72 max-w-[75vw] rounded" />
        </div>
        <Skeleton className="h-11 w-52 max-w-full rounded-md" />
      </div>
      <div className="flex gap-2" aria-hidden>
        <Skeleton className="h-11 w-[72px] rounded-md" />
        <Skeleton className="h-11 w-[92px] rounded-md opacity-55" />
        <Skeleton className="h-11 w-[92px] rounded-md opacity-55" />
      </div>
      <div className="flex flex-wrap gap-2" aria-hidden>
        <Skeleton className="h-10 w-[270px] max-w-full rounded-md" />
        <Skeleton className="h-10 w-[170px] max-w-full rounded-md" />
      </div>
      <div className="divide-y divide-[var(--terminal-border)]" aria-hidden>
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex min-h-[74px] flex-wrap items-center gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-3.5 w-12 rounded" />
                <Skeleton className="h-3 w-10 rounded" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
              <Skeleton className="h-2.5 w-44 max-w-full rounded" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <Skeleton className="h-3.5 w-20 rounded" />
              {index % 2 === 0 ? <Skeleton className="h-2.5 w-12 rounded" /> : null}
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Mirrors the standalone scheduled-trade detail page. */
export function SkeletonScheduledTradePage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("mx-auto max-w-2xl space-y-6", className)} label="Loading scheduled trade">
      <div className="space-y-2" aria-hidden>
        <Skeleton className="h-3 w-32 rounded" />
        <Skeleton className="h-7 w-48 rounded-md" />
        <Skeleton className="h-3 w-56 max-w-full rounded" />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-lg border border-[var(--terminal-border)] p-4" aria-hidden>
        {Array.from({ length: 7 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-2.5 w-16 rounded" />
            <Skeleton className={cn("h-3 w-28 max-w-full rounded", index % 2 ? "w-20" : "w-32")} />
          </div>
        ))}
      </div>
      <div className="flex gap-2" aria-hidden>
        <Skeleton className="h-11 w-20 rounded-md" />
        <Skeleton className="h-11 w-24 rounded-md" />
        <Skeleton className="h-11 w-32 rounded-md" />
      </div>
      <section>
        <SectionHeading width="w-32" />
        <div className="mt-3 rounded-lg border border-[var(--terminal-border)] px-4">
          <SkeletonListRows count={3} />
        </div>
      </section>
    </SkeletonRegion>
  );
}

/** Mirrors the security chart, quote stats, position card, and desktop order ticket. */
export function SkeletonSecurityPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-5 pb-[calc(7.75rem+env(safe-area-inset-bottom,0px))] lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8 lg:space-y-0 lg:pb-0", className)} label="Loading security">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3" aria-hidden>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-24 rounded-md" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3 w-40 rounded" />
            <div className="mt-2 flex items-end gap-3">
              <Skeleton className="h-7 w-28 rounded-md" />
              <Skeleton className="h-3 w-24 rounded" />
            </div>
          </div>
          <Skeleton className="h-11 w-32 rounded-md" />
        </div>

        <section className="space-y-3" aria-hidden>
          <div className="flex justify-end gap-0.5">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className={cn("h-11 w-11 rounded-md", index === 0 ? "opacity-100" : "opacity-50")} />
            ))}
          </div>
          <div className="relative h-[148px] overflow-hidden max-[359px]:h-[max(120px,min(148px,calc(100svh-29rem)))] min-[360px]:h-[188px] min-[375px]:h-[220px] sm:h-[320px]">
            <PortfolioLineSkeleton className="h-full sm:h-full" />
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-hidden>
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="rounded-md border border-[var(--terminal-border)] px-3 py-2.5">
              <Skeleton className="h-2.5 w-16 rounded" />
              <Skeleton className="mt-2 h-3.5 w-20 rounded" />
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-4" aria-hidden>
          <Skeleton className="h-3 w-24 rounded" />
          <Skeleton className="mt-2 h-11 w-48 max-w-full rounded-md" />
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-2.5 w-16 rounded" />
                <Skeleton className="h-3.5 w-20 rounded" />
              </div>
            ))}
          </div>
        </div>

        <section className="space-y-2" aria-hidden>
          <SectionHeading width="w-16" />
          <Skeleton className="h-3 w-full max-w-xl rounded" />
          <Skeleton className="h-3 w-40 rounded" />
        </section>
      </div>

      <aside className="hidden space-y-2 lg:sticky lg:top-20 lg:block" aria-hidden>
        <div className="space-y-3 rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-4">
          <SectionHeading width="w-16" />
          <Skeleton className="h-14 w-full rounded-md" />
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[var(--terminal-surface-2)] p-1">
            <Skeleton className="h-11 rounded-full" />
            <Skeleton className="h-11 rounded-full opacity-50" />
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[var(--terminal-surface-2)] p-1">
            <Skeleton className="h-11 rounded-full" />
            <Skeleton className="h-11 rounded-full opacity-50" />
          </div>
          <Skeleton className="h-3 w-16 rounded" />
          <Skeleton className="h-11 w-full rounded-md" />
          <div className="space-y-2 pt-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex justify-between gap-3">
                <Skeleton className="h-2.5 w-24 rounded" />
                <Skeleton className="h-2.5 w-16 rounded" />
              </div>
            ))}
          </div>
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
        <Skeleton className="h-11 w-full rounded-md" />
      </aside>
    </SkeletonRegion>
  );
}

/** Operations overview used while the retired operator console route loads. */
export function SkeletonInternalDashboard({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6", className)} label="Loading operations console">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <SkeletonStatCard key={index} />
        ))}
      </div>
      <SkeletonTable rows={6} cols={5} denser />
    </SkeletonRegion>
  );
}

/** Table-oriented fallback retained for retired operator-console paths. */
export function SkeletonInternalTablePage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-4", className)} label="Loading operations">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SkeletonHeading size="sm" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-40 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>
      <SkeletonTable rows={8} cols={6} denser />
    </SkeletonRegion>
  );
}

/** Compact fallback for uncommon routes outside the customer workspace. */
export function SkeletonGenericPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6 py-2", className)} label="Loading content">
      <PageHeading />
      <SkeletonListRows count={5} />
    </SkeletonRegion>
  );
}
