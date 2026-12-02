import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required; start the local Postgres service before testing backend.",
  );
}

const config: AppConfig = {
  PORT: 3001,
  HOST: "127.0.0.1",
  DATABASE_URL: databaseUrl,
  AI_SERVICES_URL: "http://localhost:8000",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "test",
};

const appPromise = buildApp(config);

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await (await appPromise).close();
});

describe("X-Request-ID", () => {
  it("echoes a valid incoming request ID", async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { "x-request-id": VALID },
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers["x-request-id"]).toBe(VALID);
  });

  it("replaces an invalid request ID", async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { "x-request-id": "not-a-uuid" },
    });
    expect(response.headers["x-request-id"]).toMatch(UUID);
    expect(response.headers["x-request-id"]).not.toBe("not-a-uuid");
  });

  it("forwards the request ID to ai-services calls made by the handler", async () => {
    const app = await appPromise;
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ status: "ok" }));
    await app.inject({ method: "GET", url: "/api/health", headers: { "x-request-id": VALID } });

    const [input, init] = fetch.mock.calls[0] ?? [];
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    expect(headers.get("X-Request-ID")).toBe(VALID);
  });

  it("generates one when missing", async () => {
    const app = await appPromise;
    const response = await app.inject({ method: "GET", url: "/api/v1/me" });
    expect(response.headers["x-request-id"]).toMatch(UUID);
  });
});

describe("body limit", () => {
  it("rejects JSON bodies over 64 KB", async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ email: "a@b.vn", password: "x".repeat(70_000) }),
    });
    expect(response.statusCode).toBe(413);
  });
});
