import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import type { Horizon, RecommendationList } from "../recommendations.types";

/** GET /api/v1/recommendations for one horizon (F10). */
export function useRecommendations(horizon: Horizon) {
  return useQuery({
    queryKey: ["recommendations", horizon],
    queryFn: async (): Promise<RecommendationList> => {
      const list = await unwrap(
        api.GET("/api/v1/recommendations", { params: { query: { horizon } } }),
      );
      if (!list) throw new Error("Empty recommendations response");
      return list;
    },
  });
}
