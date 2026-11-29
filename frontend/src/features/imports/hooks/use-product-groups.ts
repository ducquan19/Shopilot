import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

const suggestedKey = ["product-groups", "suggested"] as const;

/** Suggested product merge groups (F05). */
export function useSuggestedProductGroups(enabled = true) {
  return useQuery({
    queryKey: suggestedKey,
    queryFn: () =>
      unwrap(api.GET("/api/v1/product-groups", { params: { query: { status: "suggested" } } })),
    enabled,
  });
}

/** "Đồng ý" (optionally without some names) or "Không phải cùng sản phẩm". */
export function useResolveProductGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      action:
        | { type: "accept"; groupId: string; excludeMemberIds: string[] }
        | { type: "reject"; groupId: string },
    ) => {
      const params = { path: { groupId: action.groupId } };
      return action.type === "accept"
        ? unwrap(
            api.POST("/api/v1/product-groups/{groupId}/accept", {
              params,
              body: { excludeMemberIds: action.excludeMemberIds },
            }),
          )
        : unwrap(api.POST("/api/v1/product-groups/{groupId}/reject", { params }));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["product-groups"] }),
  });
}
