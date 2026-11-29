import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import type { OverviewPeriod } from "../overview.types";

/** GET /api/v1/overview for one period (F09). Keeps the previous period visible while switching. */
export function useOverview(period: OverviewPeriod) {
  return useQuery({
    queryKey: ["overview", period],
    queryFn: () => unwrap(api.GET("/api/v1/overview", { params: { query: { period } } })),
    placeholderData: keepPreviousData,
  });
}
