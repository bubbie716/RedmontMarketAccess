import * as React from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export type CheckboxProps = Omit<React.ComponentPropsWithoutRef<"input">, "type"> & {
  /** Visual styles for the decorative box (border, peer-checked:bg-*, etc.). */
  indicatorClassName?: string;
};

/**
 * Custom-styled checkbox.
 * Invisible native input over a solid decorative box — avoids Safari/Chrome
 * rendering a clipped or washed-out unchecked control.
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, indicatorClassName, ...props }, ref) => (
    <span className="relative mt-0.5 inline-flex size-5 shrink-0 items-center justify-center overflow-visible">
      <input
        type="checkbox"
        ref={ref}
        className={cn(
          "peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0",
          "disabled:cursor-not-allowed",
          className,
        )}
        {...props}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none box-border flex size-5 items-center justify-center rounded-[4px] border border-border bg-background",
          "transition-[background-color,border-color] duration-150",
          "peer-checked:border-foreground peer-checked:bg-foreground",
          // Outline (not ring+offset) so focus never looks thick or clipped.
          "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring/50",
          "peer-disabled:opacity-50",
          "peer-checked:[&>svg]:opacity-100",
          indicatorClassName,
        )}
      >
        <Check strokeWidth={3} className="size-3.5 text-primary-foreground opacity-0" />
      </span>
    </span>
  ),
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
