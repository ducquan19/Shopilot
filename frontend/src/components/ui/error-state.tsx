import { CircleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import { Button } from "./button";

type ErrorStateProps = {
  /** Never a technical message (DESIGN.md → Don'ts). */
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

/** Error state for any data view. */
export function ErrorState({
  title = "Có lỗi, vui lòng thử lại",
  description,
  onRetry,
  retryLabel = "Thử lại",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-center gap-sm px-lg py-xl text-center", className)}
    >
      <span className="mb-xs inline-flex size-12 items-center justify-center rounded-full bg-danger-container text-danger">
        <CircleAlertIcon className="size-6" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <p className="text-title-md text-on-surface">{title}</p>
      {description ? (
        <p className="max-w-[420px] text-body-md text-on-surface-muted">{description}</p>
      ) : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry} className="mt-sm">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
