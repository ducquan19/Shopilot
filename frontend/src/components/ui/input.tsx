import type * as React from "react";

import { cn } from "@/lib/utils";

/** DESIGN.md → input: 40px high, 8px radius, `outline-strong` border, teal on focus. */
function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-md border border-outline-strong bg-surface px-3 text-body-md text-on-surface placeholder:text-on-surface-muted transition-colors focus-visible:border-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
