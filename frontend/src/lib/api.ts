import type { paths } from "@shopilot/api-types";
import createClient, { type Client } from "openapi-fetch";

export type ApiClient = Client<paths>;

/**
 * Typed client for the public API in contracts/openapi.yaml.
 * Paths already start with `/api/v1`, so the default base URL is the current origin.
 */
export function createApiClient(baseUrl = ""): ApiClient {
  return createClient<paths>({ baseUrl, credentials: "include" });
}

export const api = createApiClient();
