import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "./api";
import { isUnauthorized } from "./api-errors";

export const meQueryKey = ["me"] as const;

/**
 * Current user and workspace (`GET /api/v1/me`), shared by every feature that needs the session
 * (shell, data page, landing). A 401 means signed out and is not retried.
 */
export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: () => unwrap(api.GET("/api/v1/me")),
    retry: (failureCount, error) => !isUnauthorized(error) && failureCount < 1,
  });
}
