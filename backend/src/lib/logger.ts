import { createHash } from "node:crypto";

import type { FastifyServerOptions } from "fastify";

import type { AppConfig } from "../config.ts";

/** Never logged (ADR-0011): session cookies, internal token, passwords. */
export const REDACT_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  'req.headers["x-internal-token"]',
  'res.headers["set-cookie"]',
  "*.password",
];

type LoggerOptions = Exclude<FastifyServerOptions["logger"], boolean | undefined>;

/** One JSON line per event: `ts`, `level`, `service`, `event`, `request_id`, … */
export function loggerOptions(nodeEnv: AppConfig["NODE_ENV"]): LoggerOptions | false {
  if (nodeEnv === "test") return false;
  return {
    base: { service: "backend" },
    messageKey: "event",
    redact: REDACT_PATHS,
    timestamp: () => `,"ts":"${vietnamTimestamp(Date.now())}"`,
    formatters: { level: (label: string) => ({ level: label }) },
  };
}

const VIETNAM_OFFSET_MS = 7 * 3_600_000;

/** ISO 8601 in Asia/Ho_Chi_Minh (UTC+7, no DST), like ai-services: `2026-12-03T00:30:05.123+07:00`. */
export function vietnamTimestamp(epochMs: number): string {
  return new Date(epochMs + VIETNAM_OFFSET_MS).toISOString().replace("Z", "+07:00");
}

/** Emails appear in logs only as this short hash. */
export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 12);
}
