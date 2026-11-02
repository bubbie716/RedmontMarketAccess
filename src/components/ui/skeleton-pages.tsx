import {
  Skeleton,
  SkeletonCard,
  SkeletonChart,
  SkeletonHeading,
  SkeletonRegion,
  SkeletonStatCard,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Operations overview used while the Redmont Market Access admin console loads. */
export function SkeletonInternalDashboard({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6", className)} label="Loading operations console">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonStatCard key={i} />
        ))}
      </div>
      <SkeletonTable rows={6} cols={5} denser />
    </SkeletonRegion>
  );
}

/** Table-oriented Redmont Market Access admin page. */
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

/** Markets and portfolio loading state for the customer trading app. */
export function SkeletonMarketsDashboard({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6", className)} label="Loading Redmont Market Access">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonStatCard key={i} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <SkeletonChart height={260} />
        <SkeletonCard>
          <SkeletonHeading size="sm" />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <Skeleton className="h-3 w-24 rounded" />
                <Skeleton className="h-3 w-16 rounded" />
              </div>
            ))}
          </div>
        </SkeletonCard>
      </div>
      <SkeletonTable rows={6} cols={5} />
    </SkeletonRegion>
  );
}

/** Compact fallback for uncommon routes. */
export function SkeletonGenericPage({ className }: { className?: string }) {
  return (
    <SkeletonRegion className={cn("space-y-6 py-2", className)} label="Loading content">
      <SkeletonHeading size="md" />
      <div className="grid gap-3 sm:grid-cols-3">
        <SkeletonStatCard />
        <SkeletonStatCard />
        <SkeletonStatCard />
      </div>
      <SkeletonTable rows={5} cols={4} />
    </SkeletonRegion>
  );
}
