import type { paths } from "@shopilot/api-types";
import createClient, { type Client } from "openapi-fetch";

export type ApiClient = Client<paths>;

/**
 * Typed client for the public API in contracts/openapi.yaml.
 * Paths already start with `/api/v1`, so the default base URL is the current origin.
 */
export function createApiClient(baseUrl = ""): ApiClient {
  return createClient<paths>({
    baseUrl,
    credentials: "include",
    // Resolve fetch per request (not once at creation) so test interceptors such as MSW apply.
    fetch: (request) => globalThis.fetch(request),
  });
}

/** Same-origin client: Caddy routes /api to the backend (relative URLs fail outside browsers). */
export const api = createApiClient(typeof window === "undefined" ? "" : window.location.origin);

/** A non-2xx API response. `body` is the contract's `Error` payload when present. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
    this.name = "ApiError";
  }
}

type ApiResult<T> =
  | { data: T; error?: never; response: Response }
  | { data?: never; error: unknown; response: Response };

/** Returns the response data or throws ApiError, for use in TanStack Query functions. */
export async function unwrap<T>(request: Promise<ApiResult<T>>): Promise<T> {
  const result = await request;
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(result.response.status, result.error);
  }
  return result.data as T;
}
