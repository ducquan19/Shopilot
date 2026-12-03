import { request as httpRequest } from "node:http";
import { Readable } from "node:stream";
import type { components, paths } from "@shopilot/api-types";
import { currentRequestId, withRequestId } from "../lib/request-context.ts";

type SampleConversation = components["schemas"]["SampleConversation"];

/** `cloned` carries the pre-answered sample conversations (contract `SampleConversation`). */
export type CloneSampleResult =
  { status: "cloned"; conversations: SampleConversation[] } | { status: "not_empty" };

export interface AiServicesHealthClient {
  checkHealth(): Promise<boolean>;
}

export interface AiServicesWorkspaceClient extends AiServicesHealthClient {
  initializeWorkspace(workspaceId: string): Promise<void>;
  workspaceIsEmpty(workspaceId: string): Promise<boolean>;
  /** Copies the pre-built sample workspace (F02); "not_empty" when it already has data. */
  cloneSample(workspaceId: string): Promise<CloneSampleResult>;
  /** Deletes all data, files, catalog, groups and rules of the workspace (F06). */
  deleteWorkspace(workspaceId: string): Promise<void>;
}

export interface AiServicesProxyClient {
  forward(input: {
    method: string;
    url: string;
    headers: Headers;
    body?: string | Readable | ReadableStream<Uint8Array>;
    path: string;
    workspaceId: string;
    timeoutMs: number;
    upload: boolean;
  }): Promise<Response>;
}

export function createAiServicesClient(
  baseUrl: string,
  internalToken: string,
): AiServicesWorkspaceClient {
  return {
    async checkHealth(): Promise<boolean> {
      try {
        const { default: createClient } = await import("openapi-fetch");
        const client = createClient<paths>({
          baseUrl,
          fetch: (request) => fetch(request, { signal: AbortSignal.timeout(2_000) }),
        });
        const { response } = await client.GET("/internal/health", {
          headers: withRequestId({ "X-Internal-Token": internalToken }),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
    async initializeWorkspace(workspaceId) {
      try {
        const response = await fetch(new URL(`/internal/v1/workspaces/${workspaceId}`, baseUrl), {
          method: "PUT",
          headers: withRequestId({ "X-Internal-Token": internalToken }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error("AI_SERVICES_WORKSPACE_INIT_FAILED");
      } catch {
        throw new Error("AI_SERVICES_WORKSPACE_INIT_FAILED");
      }
    },
    async deleteWorkspace(workspaceId) {
      try {
        const response = await fetch(new URL(`/internal/v1/workspaces/${workspaceId}`, baseUrl), {
          method: "DELETE",
          headers: withRequestId({ "X-Internal-Token": internalToken }),
          signal: AbortSignal.timeout(30_000),
        });
        if (response.status !== 204) throw new Error("AI_SERVICES_WORKSPACE_DELETE_FAILED");
      } catch {
        throw new Error("AI_SERVICES_WORKSPACE_DELETE_FAILED");
      }
    },
    async cloneSample(workspaceId) {
      let response: Response;
      try {
        response = await fetch(
          new URL(`/internal/v1/workspaces/${workspaceId}/clone-sample`, baseUrl),
          {
            method: "POST",
            headers: withRequestId({ "X-Internal-Token": internalToken }),
            signal: AbortSignal.timeout(10_000),
          },
        );
      } catch {
        throw new Error("AI_SERVICES_CLONE_SAMPLE_FAILED");
      }
      if (response.status === 409) return { status: "not_empty" };
      if (response.status !== 201) throw new Error("AI_SERVICES_CLONE_SAMPLE_FAILED");
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new Error("AI_SERVICES_CLONE_SAMPLE_FAILED");
      }
      if (!Array.isArray(body)) throw new Error("AI_SERVICES_CLONE_SAMPLE_FAILED");
      // ai-services validates the file against `SampleConversation` before sending it.
      return { status: "cloned", conversations: body as SampleConversation[] };
    },
    async workspaceIsEmpty(workspaceId) {
      try {
        const response = await fetch(
          new URL(`/internal/v1/workspaces/${workspaceId}/status`, baseUrl),
          {
            headers: withRequestId({ "X-Internal-Token": internalToken }),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!response.ok) throw new Error("AI_SERVICES_WORKSPACE_STATUS_FAILED");
        const status: unknown = await response.json();
        if (
          typeof status !== "object" ||
          status === null ||
          !("isEmpty" in status) ||
          typeof status.isEmpty !== "boolean"
        ) {
          throw new Error("AI_SERVICES_WORKSPACE_STATUS_INVALID");
        }
        return status.isEmpty;
      } catch {
        throw new Error("AI_SERVICES_WORKSPACE_STATUS_FAILED");
      }
    },
  };
}

export function createAiServicesProxyClient(
  baseUrl: string,
  internalToken: string,
): AiServicesProxyClient {
  return {
    async forward(input) {
      const { method, path, workspaceId, timeoutMs } = input;
      const upstreamPath = `/internal/v1/workspaces/${workspaceId}${path.slice("/api/v1".length)}`;
      const url = new URL(upstreamPath, baseUrl);
      const incoming = new URL(input.url, "http://localhost");
      url.search = incoming.search;
      const headers = new Headers(input.headers);
      headers.delete("host");
      headers.delete("content-length");
      headers.delete("transfer-encoding");
      headers.set("X-Internal-Token", internalToken);
      headers.delete("x-request-id");
      const requestId = currentRequestId();
      if (requestId) headers.set("X-Request-ID", requestId);
      try {
        if (input.upload) {
          const transport =
            url.protocol === "https:" ? (await import("node:https")).request : httpRequest;
          return await new Promise<Response>((resolve, reject) => {
            const upstreamRequest = transport(
              url,
              {
                method,
                headers: Object.fromEntries(headers.entries()),
                agent: false,
                signal: AbortSignal.timeout(timeoutMs),
              },
              (upstreamResponse) => {
                const status = upstreamResponse.statusCode ?? 502;
                const responseHeaders = new Headers();
                for (const [name, value] of Object.entries(upstreamResponse.headers)) {
                  if (typeof value === "string") responseHeaders.set(name, value);
                  else if (Array.isArray(value)) responseHeaders.set(name, value.join(", "));
                }
                const body =
                  status === 204 || status === 304
                    ? null
                    : (Readable.toWeb(upstreamResponse) as ReadableStream<Uint8Array>);
                resolve(new Response(body, { status, headers: responseHeaders }));
              },
            );
            upstreamRequest.once("error", reject);
            if (input.body instanceof Readable) input.body.pipe(upstreamRequest);
            else if (typeof input.body === "string")
              Readable.from([input.body]).pipe(upstreamRequest);
            else if (input.body) Readable.fromWeb(input.body).pipe(upstreamRequest);
            else upstreamRequest.end();
          });
        }
        return await fetch(url, {
          method,
          headers,
          body: method === "GET" || method === "HEAD" ? undefined : input.body,
          signal: AbortSignal.timeout(timeoutMs),
          ...(input.upload ? { duplex: "half" as const } : {}),
        });
      } catch {
        throw new Error("AI_SERVICES_UNAVAILABLE");
      }
    },
  };
}
