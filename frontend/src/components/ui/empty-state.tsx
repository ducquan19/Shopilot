import { InboxIcon, type LucideIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "@/lib/utils";

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  /** Animated line illustration shown instead of the icon (e.g. the hanging bag). */
  illustration?: React.ReactNode;
  /** One action, e.g. a Button. */
  action?: React.ReactNode;
  className?: string;
};

/** DESIGN.md → Empty states: line illustration, one-line title, one-line explanation, one action. */
export function EmptyState({
  title,
  description,
  icon: Icon = InboxIcon,
  illustration,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-sm px-lg py-xxl text-center", className)}>
      {illustration ?? (
        <span className="mb-xs inline-flex size-14 items-center justify-center rounded-full border border-outline bg-surface-muted text-on-surface-muted">
          <Icon className="size-6" strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
      <p className="text-title-md text-on-surface">{title}</p>
      {description ? (
        <p className="max-w-[420px] text-body-md text-on-surface-muted">{description}</p>
      ) : null}
      {action ? <div className="pt-sm">{action}</div> : null}
    </div>
  );
}
