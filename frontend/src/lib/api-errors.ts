import type { components } from "@shopilot/api-types";

import { ApiError } from "./api";

type ErrorBody = components["schemas"]["Error"];
export type ErrorCode = ErrorBody["code"];

/** Rate limits and quotas (specs/domains.md §11): their message is always shown as is. */
export const LIMIT_CODES: readonly ErrorCode[] = [
  "TOO_MANY_LOGIN_ATTEMPTS",
  "RATE_LIMITED",
  "QUESTION_QUOTA_EXCEEDED",
];

/** Generic message for any unexpected error (specs/features.md F07, DESIGN.md → Don'ts). */
export const GENERIC_ERROR_MESSAGE = "Có lỗi, vui lòng thử lại";

function isErrorBody(value: unknown): value is ErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { message?: unknown }).message === "string"
  );
}

/** The contract `Error` payload of a failed API call, if any. */
export function errorBody(error: unknown): ErrorBody | null {
  return error instanceof ApiError && isErrorBody(error.body) ? error.body : null;
}

export function errorCode(error: unknown): ErrorCode | null {
  return errorBody(error)?.code ?? null;
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/**
 * A message safe to show users: the contract's Vietnamese `message` for known business errors,
 * otherwise the generic message. Never a technical message.
 */
export function userMessage(error: unknown, known: readonly ErrorCode[] = []): string {
  const body = errorBody(error);
  if (body && (known.includes(body.code) || LIMIT_CODES.includes(body.code)) && body.message) {
    return body.message;
  }
  return GENERIC_ERROR_MESSAGE;
}
