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
    timestamp: () => `,"ts":"${new Date().toISOString()}"`,
    formatters: { level: (label: string) => ({ level: label }) },
  };
}

/** Emails appear in logs only as this short hash. */
export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 12);
}
