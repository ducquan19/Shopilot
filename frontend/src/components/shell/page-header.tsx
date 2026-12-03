import { CalendarIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "@/lib/utils";

type PageHeaderProps = {
  title: string;
  /** e.g. "Dữ liệu đến 15/11/2026", shown with a calendar icon. */
  caption?: string;
  /** Page-level controls on the right (period picker, tabs, buttons). */
  actions?: React.ReactNode;
  className?: string;
};

/** DESIGN.md → page-header: title left, page controls right. */
export function PageHeader({ title, caption, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-between gap-md pt-lg pb-md", className)}
    >
      <div className="flex flex-wrap items-baseline gap-md">
        <h1 className="text-headline-md">{title}</h1>
        {caption ? (
          <p className="flex items-center gap-xs text-label-md text-on-surface-muted">
            <CalendarIcon className="size-4 shrink-0 self-center" aria-hidden="true" />
            {caption}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-sm max-sm:w-full">{actions}</div>
      ) : null}
    </div>
  );
}
