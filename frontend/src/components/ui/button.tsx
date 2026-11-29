import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

/** DESIGN.md → button-primary / button-secondary / button-danger, plus ghost and link text buttons. */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-sm whitespace-nowrap rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: "bg-primary text-on-primary text-title-md hover:bg-primary-hover",
        secondary:
          "border border-outline-strong bg-surface text-on-surface text-title-md hover:bg-surface-muted",
        danger: "bg-danger text-on-primary text-title-md hover:opacity-90",
        ghost: "text-on-surface-muted text-label-md hover:bg-surface-muted hover:text-on-surface",
        link: "text-primary text-title-md underline-offset-4 hover:text-primary-hover hover:underline",
      },
      size: {
        md: "h-10 px-md",
        sm: "h-8 px-3",
        icon: "size-10",
      },
    },
    compoundVariants: [
      { variant: "ghost", size: "md", className: "h-8 px-sm" },
      { variant: "link", className: "h-auto px-0" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (e.g. a Next.js Link) with button styles. */
    asChild?: boolean;
  };

function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
export type { ButtonProps };
