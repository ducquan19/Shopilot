"use client";

import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";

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
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className="cursor-pointer rounded-sm px-3 py-1.5 text-body-md whitespace-nowrap text-on-surface-muted transition-colors hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-50 data-[state=on]:bg-surface data-[state=on]:text-title-md data-[state=on]:text-on-surface data-[state=on]:shadow-card"
        >
          {option.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
