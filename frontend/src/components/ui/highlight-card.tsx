import { ArrowRightIcon, LightbulbIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type HighlightItem = { title: string; detail: string };

type HighlightCardProps = {
  title?: string;
  items: readonly HighlightItem[];
  /** "Xem tất cả đề xuất →" */
  linkLabel?: string;
  href?: string;
  /** Shown when there are no items. */
  emptyText?: string;
  className?: string;
};

/** Amber card "Đề xuất nổi bật" on Tổng quan (one of the few places amber is allowed). */
export function HighlightCard({
  title = "Đề xuất nổi bật",
  items,
  linkLabel = "Xem tất cả đề xuất",
  href = "/recommendations",
  emptyText = "Chưa phát hiện điểm cần chú ý",
  className,
}: HighlightCardProps) {
  return (
    <section
      className={cn(
        "flex flex-col gap-md rounded-lg border border-accent bg-accent-container p-lg text-on-accent-container shadow-card",
        className,
      )}
    >
      <header className="flex items-center gap-sm">
        <LightbulbIcon className="size-5 shrink-0" aria-hidden="true" />
        <h2 className="text-title-md">{title}</h2>
      </header>
      {items.length === 0 ? (
        <p className="rounded-md bg-surface p-3 text-body-md text-on-surface-muted">{emptyText}</p>
      ) : null}
      <ol className="flex flex-col gap-sm">
        {items.map((item, index) => (
          <li key={item.title} className="flex gap-sm rounded-md bg-surface p-3 text-on-surface">
            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-container text-label-md text-on-accent-container">
              {index + 1}
            </span>
            <span className="flex flex-col gap-xs">
              <span className="text-title-md text-pretty">{item.title}</span>
              <span className="text-label-md text-on-surface-muted">{item.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <Link
        href={href}
        className="inline-flex items-center gap-xs self-start text-title-md text-on-accent-container underline-offset-4 hover:underline"
      >
        {linkLabel}
        <ArrowRightIcon className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}
