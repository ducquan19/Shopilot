import type * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Section label above a title: amber LED square, "↗", uppercase signage text.
 * `tone="inverse"` is for the full-width ember band, where the square turns ink.
 */
export function Eyebrow({
  className,
  tone = "default",
  children,
  ...props
}: React.ComponentProps<"p"> & { tone?: "default" | "inverse" }) {
  return (
    <p
      className={cn(
        "flex items-center gap-sm text-eyebrow",
        tone === "default" ? "text-on-surface-muted" : "text-on-signal",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0", tone === "default" ? "bg-primary" : "bg-on-signal")}
      />
      <span aria-hidden="true">↗</span>
      {children}
    </p>
  );
}
