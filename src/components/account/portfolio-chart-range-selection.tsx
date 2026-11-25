import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  computeBucketSelectionMetrics,
  formatSelectionPerformanceDisplay,
  isPointerDragPastThreshold,
  isSelectionVisible,
  normalizeBucketSelectionIndices,
  resolveBucketIndexAtPointer,
  type PortfolioChartSelectionIndices,
} from "@/lib/account/portfolio-chart-range-selection";
import {
  getDisplayTimeDomain,
  getSeriesValueBounds,
  mapPointerToTimestamp,
  mapTimestampToPlotX,
  mapValueToPlotY,
  PORTFOLIO_CHART_MARGIN,
  resolveAllBucketKind,
  type PortfolioChartBucket,
  type PortfolioChartPoint,
  type PortfolioTimeRange,
} from "@/lib/account/portfolio-chart-series";
import { dollars } from "@/lib/format/money-display";
import { cn } from "@/lib/utils";

type ChartMargin = typeof PORTFOLIO_CHART_MARGIN;

export type ChartSelectionGeometry = {
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  left: number;
  width: number;
};

function getPlotFromRect(rect: DOMRect, margin: ChartMargin) {
  return {
    left: margin.left,
    top: margin.top,
    width: rect.width - margin.left - margin.right,
    height: rect.height - margin.top - margin.bottom,
  };
}

export function resolveSelectionGeometry(
  buckets: PortfolioChartBucket[],
  displaySeries: PortfolioChartPoint[],
  selection: PortfolioChartSelectionIndices,
  rect: DOMRect,
  margin: ChartMargin = PORTFOLIO_CHART_MARGIN,
): ChartSelectionGeometry | null {
  if (!isSelectionVisible(selection)) return null;

  const { startIndex, endIndex } = normalizeBucketSelectionIndices(
    selection.startIndex,
    selection.endIndex,
  );
  const startBucket = buckets[startIndex];
  const endBucket = buckets[endIndex];
  if (!startBucket || !endBucket) return null;

  const plot = getPlotFromRect(rect, margin);
  const timeDomain = getDisplayTimeDomain(displaySeries);
  const valueBounds = getSeriesValueBounds(displaySeries);

  const startX = mapTimestampToPlotX(startBucket.at, plot, timeDomain);
  const endX = mapTimestampToPlotX(endBucket.at, plot, timeDomain);
  const startY = mapValueToPlotY(startBucket.v, plot, valueBounds);
  const endY = mapValueToPlotY(endBucket.v, plot, valueBounds);

  return {
    startX,
    endX,
    startY,
    endY,
    left: Math.min(startX, endX),
    width: Math.abs(endX - startX),
  };
}

export function PortfolioChartSelectionOverlay({
  geometry,
  margin = PORTFOLIO_CHART_MARGIN,
}: {
  geometry: ChartSelectionGeometry;
  margin?: ChartMargin;
}) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute z-[1] bg-gold/10"
        style={{
          left: geometry.left,
          top: margin.top,
          width: geometry.width,
          bottom: margin.bottom,
        }}
      />
      {[geometry.startX, geometry.endX].map((x) => (
        <div
          key={x}
          aria-hidden
          className="pointer-events-none absolute z-[2] w-px border-l border-dashed border-gold/70"
          style={{
            left: x,
            top: margin.top,
            bottom: margin.bottom,
          }}
        />
      ))}
      {[
        { x: geometry.startX, y: geometry.startY },
        { x: geometry.endX, y: geometry.endY },
      ].map((point) => (
        <div
          key={`${point.x}-${point.y}`}
          aria-hidden
          className="pointer-events-none absolute z-[4] size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-gold"
          style={{ left: point.x, top: point.y }}
        />
      ))}
    </>
  );
}

const SELECTION_TOOLTIP_GAP = 20;
const SELECTION_TOOLTIP_EDGE = 8;
// Includes the tooltip's estimated width plus the gap from a selection edge.
const SELECTION_TOOLTIP_WIDTH_ESTIMATE = 260;

export function resolveSelectionTooltipPosition({
  geometry,
  containerWidth,
  containerHeight,
  margin = PORTFOLIO_CHART_MARGIN,
}: {
  geometry: ChartSelectionGeometry;
  containerWidth: number;
  containerHeight: number;
  margin?: ChartMargin;
}): { left: number; top: number; transform: string } {
  const plotTop = margin.top;
  const plotBottom = containerHeight - margin.bottom;
  // Shaded column spans the full plot height — anchor to its vertical center, not marker Y.
  const shadedMidY = (plotTop + plotBottom) / 2;

  const selectionRight = geometry.left + geometry.width;
  const spaceLeft = geometry.left - SELECTION_TOOLTIP_EDGE;
  const spaceRight = containerWidth - SELECTION_TOOLTIP_EDGE - selectionRight;
  const leftCanFit = spaceLeft >= SELECTION_TOOLTIP_WIDTH_ESTIMATE;
  const rightCanFit = spaceRight >= SELECTION_TOOLTIP_WIDTH_ESTIMATE;

  // A wide selected range can leave too little room at either endpoint. Center
  // its summary in the chart instead of letting the card get clipped.
  if (!leftCanFit && !rightCanFit) {
    return {
      left: containerWidth / 2,
      top: shadedMidY,
      transform: "translate(-50%, -50%)",
    };
  }

  const placeOnLeft = leftCanFit && (!rightCanFit || spaceLeft >= spaceRight);

  return {
    left: placeOnLeft
      ? geometry.left - SELECTION_TOOLTIP_GAP
      : selectionRight + SELECTION_TOOLTIP_GAP,
    top: shadedMidY,
    transform: placeOnLeft ? "translate(-100%, -50%)" : "translate(0, -50%)",
  };
}

export function PortfolioChartSelectionTooltip({
  timeRange,
  selection,
  buckets,
  geometry,
  containerWidth,
  containerHeight,
  formatValue = dollars,
}: {
  timeRange: PortfolioTimeRange;
  selection: PortfolioChartSelectionIndices;
  buckets: PortfolioChartBucket[];
  geometry: ChartSelectionGeometry;
  containerWidth: number;
  containerHeight: number;
  /** Absolute/delta money formatter — price charts should pass asset-aware precision. */
  formatValue?: (value: number) => string;
}) {
  const metrics = useMemo(
    () => computeBucketSelectionMetrics(buckets, selection.startIndex, selection.endIndex),
    [buckets, selection.endIndex, selection.startIndex],
  );

  const allBucketKind = useMemo(() => {
    if (timeRange !== "ALL" || buckets.length === 0) return undefined;
    return resolveAllBucketKind(buckets[0]!.startAt, buckets[buckets.length - 1]!.endAt);
  }, [buckets, timeRange]);

  if (!metrics) return null;

  const display = formatSelectionPerformanceDisplay(metrics, timeRange, formatValue, {
    allBucketKind,
  });
  const { left, top, transform } = resolveSelectionTooltipPosition({
    geometry,
    containerWidth,
    containerHeight,
  });

  return (
    <div
      className="pointer-events-none absolute z-[5] w-max max-w-[calc(100%-1rem)]"
      style={{ left, top, transform }}
    >
      <div className="rounded-lg border border-border-strong bg-surface-2 px-4 py-3 shadow-sm">
        <div className="type-meta whitespace-nowrap text-[10px] leading-relaxed text-muted-foreground">
          {display.rangeLabel}
        </div>
        <div
          className={cn(
            "tabular mt-1.5 whitespace-nowrap text-sm font-semibold leading-relaxed",
            display.positive ? "text-[var(--success)]" : "text-[var(--danger)]",
          )}
        >
          {display.amountLabel}
        </div>
        <div
          className={cn(
            "tabular mt-1 whitespace-nowrap text-xs leading-relaxed",
            display.positive ? "text-[var(--success)]" : "text-[var(--danger)]",
          )}
        >
          {display.percentLabel}
        </div>
      </div>
    </div>
  );
}
export function usePortfolioChartRangeSelection({
  containerRef,
  buckets,
  displaySeries,
  range,
  disabled = false,
  margin = PORTFOLIO_CHART_MARGIN,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  buckets: PortfolioChartBucket[];
  displaySeries: PortfolioChartPoint[];
  range: PortfolioTimeRange;
  disabled?: boolean;
  margin?: ChartMargin;
}) {
  const [selection, setSelection] = useState<PortfolioChartSelectionIndices | null>(null);
  const draggingRef = useRef(false);
  const previousBucketsRef = useRef(buckets);
  const previousRangeRef = useRef(range);
  const pendingPressRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startIndex: number;
  } | null>(null);

  const clearSelection = useCallback(() => {
    draggingRef.current = false;
    pendingPressRef.current = null;
    setSelection(null);
  }, []);

  const resolveIndexFromClientX = useCallback(
    (clientX: number): number => {
      const node = containerRef.current;
      if (!node || buckets.length === 0) return 0;

      const rect = node.getBoundingClientRect();
      const plot = getPlotFromRect(rect, margin);
      const timeDomain = getDisplayTimeDomain(displaySeries);
      const localX = clientX - rect.left;
      const pointerAt = mapPointerToTimestamp(localX, plot, timeDomain);
      return resolveBucketIndexAtPointer(buckets, pointerAt);
    },
    [buckets, containerRef, displaySeries, margin],
  );
  const resolveIndexFromClientXRef = useRef(resolveIndexFromClientX);
  resolveIndexFromClientXRef.current = resolveIndexFromClientX;

  useEffect(() => {
    const previousBuckets = previousBucketsRef.current;
    const previousRange = previousRangeRef.current;

    if (previousRange !== range) {
      clearSelection();
    } else if (previousBuckets !== buckets) {
      const remapIndex = (index: number) => {
        const previousBucket = previousBuckets[index];
        return previousBucket
          ? resolveBucketIndexAtPointer(buckets, previousBucket.at)
          : 0;
      };

      const pendingPress = pendingPressRef.current;
      if (pendingPress) {
        pendingPressRef.current = {
          ...pendingPress,
          startIndex: remapIndex(pendingPress.startIndex),
        };
      }

      if (draggingRef.current) {
        setSelection((current) =>
          current
            ? {
                ...current,
                startIndex: remapIndex(current.startIndex),
                endIndex: remapIndex(current.endIndex),
              }
            : current,
        );
      }
    }

    previousBucketsRef.current = buckets;
    previousRangeRef.current = range;
  }, [buckets, clearSelection, range]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || disabled) return;

    const beginDrag = (pointerId: number, startIndex: number, clientX: number) => {
      const endIndex = resolveIndexFromClientXRef.current(clientX);
      draggingRef.current = true;
      pendingPressRef.current = null;
      setSelection({ startIndex, endIndex, isDragging: true });
      if (!element.hasPointerCapture(pointerId)) {
        element.setPointerCapture(pointerId);
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      // Defer capture/preventDefault until movement confirms a drag so taps
      // can still pin the hover tooltip on touch devices.
      const index = resolveIndexFromClientXRef.current(event.clientX);
      pendingPressRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startIndex: index,
      };
      draggingRef.current = false;
    };

    const handlePointerMove = (event: PointerEvent) => {
      const pending = pendingPressRef.current;
      if (pending && pending.pointerId === event.pointerId && !draggingRef.current) {
        if (
          isPointerDragPastThreshold(
            pending.startX,
            pending.startY,
            event.clientX,
            event.clientY,
          )
        ) {
          event.preventDefault();
          beginDrag(pending.pointerId, pending.startIndex, event.clientX);
        }
        return;
      }

      if (!draggingRef.current) return;
      event.preventDefault();
      const index = resolveIndexFromClientXRef.current(event.clientX);
      setSelection((current) =>
        current ? { ...current, endIndex: index, isDragging: true } : null,
      );
    };

    const releaseSelection = (event: PointerEvent) => {
      const pending = pendingPressRef.current;
      if (pending && pending.pointerId === event.pointerId) {
        pendingPressRef.current = null;
      }

      if (!draggingRef.current) return;
      draggingRef.current = false;
      if (element.hasPointerCapture(event.pointerId)) {
        element.releasePointerCapture(event.pointerId);
      }
      setSelection(null);
    };

    element.addEventListener("pointerdown", handlePointerDown);
    element.addEventListener("pointermove", handlePointerMove);
    element.addEventListener("pointerup", releaseSelection);
    element.addEventListener("pointercancel", releaseSelection);

    return () => {
      element.removeEventListener("pointerdown", handlePointerDown);
      element.removeEventListener("pointermove", handlePointerMove);
      element.removeEventListener("pointerup", releaseSelection);
      element.removeEventListener("pointercancel", releaseSelection);
    };
  }, [containerRef, disabled]);

  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearSelection();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [clearSelection, disabled]);

  const isSelecting = selection?.isDragging ?? false;

  return {
    selection,
    isSelecting,
    clearSelection,
  };
}
