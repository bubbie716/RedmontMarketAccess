"use client";

import { cn } from "@/lib/utils";

export type SegmentedChoice<Value extends string> = {
  value: Value;
  label: string;
  activeTextClassName?: string;
  disabled?: boolean;
  dataTradeSide?: string;
};

export function AnimatedSegmentedControl<Value extends string>({
  ariaLabel,
  className,
  optionClassName,
  spacing = "compact",
  indicatorClassName,
  options,
  value,
  onValueChange,
}: {
  ariaLabel: string;
  className: string;
  optionClassName?: string;
  spacing?: "compact" | "relaxed";
  indicatorClassName: string;
  options: readonly SegmentedChoice<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const optionCount = Math.max(1, options.length);
  const gapRem = spacing === "relaxed" ? 0.5 : 0.25;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("relative grid p-1", spacing === "relaxed" ? "gap-2" : "gap-1", className)}
      style={{ gridTemplateColumns: `repeat(${optionCount}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-1 left-1 rounded-full shadow-sm transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none",
          indicatorClassName,
        )}
        style={{
          width: `calc(${100 / optionCount}% - ${(0.5 + gapRem * (optionCount - 1)) / optionCount}rem)`,
          transform: activeIndex === 0
            ? undefined
            : `translateX(calc(${activeIndex * 100}% + ${activeIndex * gapRem}rem))`,
        }}
      />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            data-trade-side={option.dataTradeSide}
            aria-pressed={selected}
            disabled={option.disabled}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "relative z-10 inline-flex min-h-11 items-center justify-center rounded-md text-[13px] font-medium transition-colors duration-200 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50",
              optionClassName,
              selected ? option.activeTextClassName : "text-[var(--terminal-muted)]",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
