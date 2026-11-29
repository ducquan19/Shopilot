import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required; start the local Postgres service before testing backend.",
  );
}

const pool = new Pool({ connectionString: databaseUrl });
const config: AppConfig = {
  PORT: 3001,
  HOST: "127.0.0.1",
  DATABASE_URL: databaseUrl,
  AI_SERVICES_URL: "http://localhost:8000",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "test",
};
const appPromise = buildApp(config);

afterAll(async () => {
  await (await appPromise).close();
  await pool.end();
});

describe("GET /api/health", () => {
  it("returns 200 when Postgres and ai-services are healthy", async () => {
    await pool.query("SELECT 1");
    const app = await appPromise;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    try {
      const response = await app.inject({ method: "GET", url: "/api/health" });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: "ok" });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns a sanitized 503 when ai-services is unavailable", async () => {
    const app = await appPromise;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("private network detail");
    };
    try {
      const response = await app.inject({ method: "GET", url: "/api/health" });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        code: "INTERNAL_ERROR",
        message: "Dịch vụ tạm thời chưa sẵn sàng",
      });
      expect(response.body).not.toContain("private network detail");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
