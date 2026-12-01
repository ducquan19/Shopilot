import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import type { Horizon, Recommendation, RecommendationList } from "../recommendations.types";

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

export type FeedbackValue = NonNullable<Recommendation["feedback"]>;

/**
 * PUT …/recommendations/{id}/feedback (F12). The card updates at once: "Không phù hợp" removes it
 * (it stays hidden until its signal changes, domains §9), "Hữu ích" marks it. The overview's
 * highlighted recommendations are refreshed afterwards.
 */
export function useRecommendationFeedback(horizon: Horizon) {
  const queryClient = useQueryClient();
  const key = ["recommendations", horizon];
  return useMutation({
    mutationFn: ({ id, value }: { id: string; value: FeedbackValue }) =>
      unwrap(
        api.PUT("/api/v1/recommendations/{recommendationId}/feedback", {
          params: { path: { recommendationId: id } },
          body: { value },
        }),
      ),
    onMutate: async ({ id, value }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<RecommendationList>(key);
      if (previous) {
        queryClient.setQueryData<RecommendationList>(key, {
          ...previous,
          items:
            value === "not_relevant"
              ? previous.items.filter((item) => item.id !== id)
              : previous.items.map((item) =>
                  item.id === id ? { ...item, feedback: value } : item,
                ),
        });
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recommendations"] }),
        queryClient.invalidateQueries({ queryKey: ["overview"] }),
      ]),
  });
}
