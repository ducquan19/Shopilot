"use client";

import { RouteError } from "@/components/shell/route-error";

/** Errors inside an app page: shown under the top nav, which keeps working. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return <RouteError retry={retry} />;
}
