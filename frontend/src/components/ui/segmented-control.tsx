"use client";

import { motion, useReducedMotion } from "motion/react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { useId } from "react";

import { EASE_BOARD, INDICATOR_DURATION } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = { value: T; label: string; disabled?: boolean };

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Accessible name, e.g. "Khoảng thời gian". */
  label: string;
  className?: string;
};

/** Period picker on Tổng quan ("Tháng vừa rồi" / "Quý này" / "Năm nay" / "Toàn bộ"). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  className,
}: SegmentedControlProps<T>) {
  const indicatorId = useId();
  const reduced = useReducedMotion();
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      aria-label={label}
      onValueChange={(next) => {
        // Radix sends "" when the active item is clicked again; keep one option selected.
        const option = options.find((item) => item.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(
        "inline-flex items-center gap-xs rounded-md border border-outline bg-surface-muted p-xs",
        // Under 640px the options share the full width; long labels wrap (DESIGN.md → Layout).
        "max-sm:grid max-sm:w-full max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:items-stretch",
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className="relative cursor-pointer rounded-sm px-3 py-1.5 text-body-md whitespace-nowrap max-sm:min-h-11 max-sm:px-xs max-sm:whitespace-normal text-on-surface-muted transition-colors hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-50 data-[state=on]:text-title-md data-[state=on]:text-on-surface"
        >
          {/* The selected pill slides to the new option (DESIGN.md → Shapes & Motion). */}
          {option.value === value ? (
            <motion.span
              layoutId={indicatorId}
              aria-hidden="true"
              className="absolute inset-0 rounded-sm bg-surface shadow-card"
              transition={
                reduced ? { duration: 0 } : { duration: INDICATOR_DURATION, ease: EASE_BOARD }
              }
            />
          ) : null}
          <span className="relative">{option.label}</span>
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
