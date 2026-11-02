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
  indicatorClassName,
  options,
  value,
  onValueChange,
}: {
  ariaLabel: string;
  className: string;
  indicatorClassName: string;
  options: readonly [SegmentedChoice<Value>, SegmentedChoice<Value>];
  value: Value;
  onValueChange: (value: Value) => void;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <div role="group" aria-label={ariaLabel} className={cn("relative grid grid-cols-2 gap-1 p-1", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-1 left-1 rounded-full shadow-sm transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none",
          indicatorClassName,
        )}
        style={{
          width: "calc(50% - 0.375rem)",
          transform: activeIndex === 0 ? undefined : "translateX(calc(100% + 0.25rem))",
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
