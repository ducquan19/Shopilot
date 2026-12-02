import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The incoming `X-Request-ID` when it is a UUID, otherwise a new one (ADR-0011). */
export function requestIdFrom(header: unknown): string {
  return typeof header === "string" && UUID.test(header) ? header : randomUUID();
}

/** Context of the request being handled, so ai-services clients can forward its ID. */
export const requestStore = new AsyncLocalStorage<{ requestId: string }>();

export function currentRequestId(): string | undefined {
  return requestStore.getStore()?.requestId;
}

/** `headers` plus `X-Request-ID` when called while handling a request. */
export function withRequestId(headers: Record<string, string>): Record<string, string> {
  const requestId = currentRequestId();
  return requestId ? { ...headers, "X-Request-ID": requestId } : headers;
}
