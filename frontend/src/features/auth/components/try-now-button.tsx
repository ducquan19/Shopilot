"use client";

import { Loader2Icon } from "lucide-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { cn } from "@/lib/utils";

import { useTryNow } from "../hooks/use-auth-mutations";

/** "Dùng thử ngay": signs in as a new demo user with sample data (F02). */
export function TryNowButton({
  variant = "primary",
  className,
  caption,
}: {
  variant?: ButtonProps["variant"];
  className?: string;
  /** Line under the button, e.g. "Không cần đăng ký · Có sẵn dữ liệu mẫu". */
  caption?: string;
}) {
  const tryNow = useTryNow();
  return (
    <div className={cn("flex flex-col gap-xs", className)}>
      <Button
        variant={variant}
        className="h-11 w-full"
        disabled={tryNow.isPending}
        aria-busy={tryNow.isPending}
        onClick={() => tryNow.mutate()}
      >
        {tryNow.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
        Dùng thử ngay
      </Button>
      {tryNow.isError ? (
        <p role="alert" className="text-label-md text-danger">
          {GENERIC_ERROR_MESSAGE}
        </p>
      ) : caption ? (
        <p className="text-label-md text-on-surface-muted">{caption}</p>
      ) : null}
    </div>
  );
}
