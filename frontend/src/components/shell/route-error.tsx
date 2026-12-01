"use client";

import { CircleAlertIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";

import { StatusScreen } from "./status-screen";

/**
 * What a route error boundary shows (app/error.tsx, app/(app)/error.tsx, global-error.tsx):
 * "Có lỗi, vui lòng thử lại" (specs) with "Thử lại", never the technical error. The icon
 * shakes once as the screen appears.
 */
export function RouteError({ retry, fullPage = false }: { retry: () => void; fullPage?: boolean }) {
  return (
    <StatusScreen
      role="alert"
      fullPage={fullPage}
      illustration={
        <span className="error-shake inline-flex size-16 items-center justify-center rounded-full bg-danger-container text-danger">
          <CircleAlertIcon className="size-8" strokeWidth={1.5} />
        </span>
      }
      title={GENERIC_ERROR_MESSAGE}
      actions={
        <>
          <Button onClick={() => retry()}>
            <RotateCcwIcon aria-hidden="true" />
            Thử lại
          </Button>
          <Button variant="secondary" asChild>
            <Link href="/">Về Trang chủ</Link>
          </Button>
        </>
      }
    />
  );
}
