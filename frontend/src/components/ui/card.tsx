import type * as React from "react";

import { cn } from "@/lib/utils";

/** DESIGN.md → card: white surface, 1px outline, 12px radius, soft shadow, 24px padding. */
function Card({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="card"
      className={cn(
        "flex flex-col gap-md rounded-lg border border-outline bg-surface p-lg text-on-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="card-header"
      className={cn("flex flex-wrap items-baseline justify-between gap-sm", className)}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 data-slot="card-title" className={cn("text-title-md", className)} {...props} />;
}

function CardCaption({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="card-caption"
      className={cn("text-label-md text-on-surface-muted", className)}
      {...props}
    />
  );
}

export { Card, CardCaption, CardHeader, CardTitle };
