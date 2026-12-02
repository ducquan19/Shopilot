import type { components } from "@shopilot/api-types";

import { withRequestId } from "../lib/request-context.ts";

type Answer = components["schemas"]["Answer"];
type AnswerRequest = components["schemas"]["AnswerRequest"];
type RowSet = components["schemas"]["RowSet"];

/** Backend timeout for one answer (contract: 30 s → `kind = error`). */
export const ANSWER_TIMEOUT_MS = 30_000;

export interface AiServicesChatClient {
  /** `POST /internal/v1/workspaces/{id}/answers`; throws on timeout or failure. */
  answer(workspaceId: string, request: AnswerRequest): Promise<Answer>;
  /** Source rows of a stored answer (F08); null when ai-services does not know it. */
  sourceRows(workspaceId: string, answerId: string): Promise<RowSet | null>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function createAiServicesChatClient(
  baseUrl: string,
  internalToken: string,
  timeoutMs = ANSWER_TIMEOUT_MS,
): AiServicesChatClient {
  const headers = { "X-Internal-Token": internalToken, "Content-Type": "application/json" };
  return {
    async answer(workspaceId, request) {
      const response = await fetch(
        new URL(`/internal/v1/workspaces/${workspaceId}/answers`, baseUrl),
        {
          method: "POST",
          headers: withRequestId(headers),
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (!response.ok) throw new Error("AI_SERVICES_ANSWER_FAILED");
      const body: unknown = await response.json();
      if (!isObject(body) || typeof body.answerId !== "string" || typeof body.text !== "string") {
        throw new Error("AI_SERVICES_ANSWER_INVALID");
      }
      return body as Answer;
    },
    async sourceRows(workspaceId, answerId) {
      const response = await fetch(
        new URL(
          `/internal/v1/workspaces/${workspaceId}/answers/${encodeURIComponent(answerId)}/source-rows`,
          baseUrl,
        ),
        { headers: withRequestId(headers), signal: AbortSignal.timeout(10_000) },
      );
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("AI_SERVICES_SOURCE_ROWS_FAILED");
      return (await response.json()) as RowSet;
    },
  };
}
