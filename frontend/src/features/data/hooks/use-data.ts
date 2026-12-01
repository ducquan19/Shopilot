import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

/** Committed tables with their catalog entry (F06). */
export function useTables() {
  return useQuery({ queryKey: ["tables"], queryFn: () => unwrap(api.GET("/api/v1/tables")) });
}

/** First 50 rows of a table (F06). */
export function useTableRows(tableId: string | null) {
  return useQuery({
    queryKey: ["tables", tableId, "rows"],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/tables/{tableId}/rows", {
          params: { path: { tableId: tableId ?? "" }, query: { limit: 50 } },
        }),
      ),
    enabled: tableId !== null,
  });
}

/** Import batches, newest first (F06). */
export function useImportBatches() {
  return useQuery({ queryKey: ["imports"], queryFn: () => unwrap(api.GET("/api/v1/imports")) });
}

/** Delete a batch and all rows it imported; data views are refreshed (F06). */
export function useDeleteImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (batchId: string) => {
      const { response } = await api.DELETE("/api/v1/imports/{batchId}", {
        params: { path: { batchId } },
      });
      if (!response.ok && response.status !== 404)
        throw new Error(`Delete failed: ${response.status}`);
    },
    // Tables, overview, recommendations and chat answers change with the data.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Confirmed product groups ("Sản phẩm đã ghép", F05/F06). */
export function useMergedGroups() {
  return useQuery({
    queryKey: ["product-groups", "confirmed"],
    queryFn: () =>
      unwrap(api.GET("/api/v1/product-groups", { params: { query: { status: "confirmed" } } })),
  });
}

/** Undo a confirmed group: its names become separate products again (F05). */
export function useUndoGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      const { response } = await api.DELETE("/api/v1/product-groups/{groupId}", {
        params: { path: { groupId } },
      });
      if (!response.ok) throw new Error(`Undo failed: ${response.status}`);
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** "Xóa workspace" (F06): needs the exact workspace name. */
export function useDeleteWorkspace() {
  return useMutation({
    mutationFn: async (confirmName: string) => {
      const result = await api.DELETE("/api/v1/workspace", { body: { confirmName } });
      if (!result.response.ok)
        throw Object.assign(new Error("Delete workspace failed"), { body: result.error });
    },
  });
}

export const rulesKey = ["rules"] as const;

/** Workspace rulebook, newest first ("Quy tắc dữ liệu", F06, domains §4.1). */
export function useRules() {
  return useQuery({ queryKey: rulesKey, queryFn: () => unwrap(api.GET("/api/v1/rules")) });
}

/** Change a rule's option. View rules change the numbers at once, so every data view refreshes. */
export function useUpdateRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ruleId, option }: { ruleId: string; option: string }) =>
      unwrap(
        api.PATCH("/api/v1/rules/{ruleId}", { params: { path: { ruleId } }, body: { option } }),
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Delete a rule; its question is asked again at the next import that needs it (F06). */
export function useDeleteRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ruleId: string) => {
      const { response } = await api.DELETE("/api/v1/rules/{ruleId}", {
        params: { path: { ruleId } },
      });
      if (!response.ok && response.status !== 404)
        throw new Error(`Delete failed: ${response.status}`);
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
