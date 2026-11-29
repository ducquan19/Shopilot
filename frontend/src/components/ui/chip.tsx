import type * as React from "react";

import { cn } from "@/lib/utils";

const chipClass =
  "inline-flex items-center rounded-full bg-surface-muted px-3 py-xs text-label-md text-on-surface";

/** DESIGN.md → chip: a static label (data source, recommendation area). */
function Chip({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="chip" className={cn(chipClass, className)} {...props} />;
}

/** Clickable chip, e.g. follow-up questions under an answer. Long Vietnamese text wraps. */
function ChipButton({ className, type = "button", ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type={type}
      data-slot="chip-button"
      className={cn(
        chipClass,
        "cursor-pointer text-left transition-colors hover:bg-outline",
        className,
      )}
      {...props}
    />
  );
}

/** Rectangular stat pill used for evidence ("12/2025: 58.300.000đ"). */
function StatPill({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="stat-pill"
      className={cn(
        "inline-flex items-center rounded-md bg-surface-muted px-3 py-xs text-label-md text-on-surface tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { Chip, ChipButton, StatPill };
