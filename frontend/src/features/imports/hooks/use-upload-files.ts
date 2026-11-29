import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import type { ImportBatch } from "../imports.types";
import { type SelectedFile, uploadable, uploadForm } from "../upload-files";
import { importBatchKey } from "./use-import-batch";

/** POST /api/v1/imports (F03): uploads the valid files and starts an import batch. */
export function useUploadFiles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (files: readonly SelectedFile[]): Promise<ImportBatch> => {
      const form = uploadForm(files);
      const batch = await unwrap(
        api.POST("/api/v1/imports", {
          // Binary parts are typed as strings by the generator; the FormData is what is sent.
          body: {
            files: uploadable(files).map((item) => item.file.name),
            sourceNames: uploadable(files).map((item) => item.sourceName),
          },
          bodySerializer: () => form,
        }),
      );
      if (!batch) throw new Error("Empty import batch response");
      return batch;
    },
    onSuccess: (batch) => {
      queryClient.setQueryData(importBatchKey(batch.id), batch);
      void queryClient.invalidateQueries({ queryKey: ["imports"], exact: true });
    },
  });
}
