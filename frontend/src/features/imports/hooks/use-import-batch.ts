import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import type { ConfirmImportRequest, ImportStatus } from "../imports.types";

const POLL_MS = 2000;
const POLLING: readonly ImportStatus[] = ["processing", "committing"];

export const importBatchKey = (batchId: string) => ["imports", batchId] as const;

/** Import batch, polled every 2 s while processing or committing (contracts → POST /imports). */
export function useImportBatch(batchId: string) {
  return useQuery({
    queryKey: importBatchKey(batchId),
    queryFn: () => unwrap(api.GET("/api/v1/imports/{batchId}", { params: { path: { batchId } } })),
    refetchInterval: (query) =>
      query.state.data && POLLING.includes(query.state.data.status) ? POLL_MS : false,
  });
}

/** Confirm column roles and commit the batch (F04). */
export function useConfirmImport(batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ConfirmImportRequest) =>
      unwrap(
        api.POST("/api/v1/imports/{batchId}/confirm", { params: { path: { batchId } }, body }),
      ),
    onSuccess: (batch) => queryClient.setQueryData(importBatchKey(batchId), batch),
  });
}
