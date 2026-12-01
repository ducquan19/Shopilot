"use client";

import { RouteError } from "@/components/shell/route-error";

/** Errors on public pages (Trang chủ, Đăng nhập, Đăng ký): a full page with the logo. */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return <RouteError retry={retry} fullPage />;
}
