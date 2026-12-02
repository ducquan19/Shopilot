import { Writable } from "node:stream";

import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAiServicesChatClient } from "../src/clients/ai-services-chat.ts";
import { emailHash, loggerOptions, vietnamTimestamp } from "../src/lib/logger.ts";
import { requestIdFrom, requestStore } from "../src/lib/request-context.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requestIdFrom", () => {
  it("keeps a valid UUID", () => {
    expect(requestIdFrom(VALID)).toBe(VALID);
  });

  it.each([["abc"], ["x".repeat(10_000)], [`${VALID}\nX-Evil: 1`], [undefined], [["a", "b"]]])(
    "replaces %j with a fresh UUID",
    (header) => {
      const id = requestIdFrom(header);
      expect(id).toMatch(UUID);
      expect(id).not.toBe(header);
    },
  );
});

describe("emailHash", () => {
  it("is 12 hex characters and ignores case and spaces", () => {
    expect(emailHash("  A@B.vn ")).toBe(emailHash("a@b.vn"));
    expect(emailHash("a@b.vn")).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe("vietnamTimestamp", () => {
  it("formats in Asia/Ho_Chi_Minh with its offset", () => {
    expect(vietnamTimestamp(Date.parse("2026-12-02T17:30:05.123Z"))).toBe(
      "2026-12-03T00:30:05.123+07:00",
    );
  });
});

describe("loggerOptions", () => {
  it("is off in tests", () => {
    expect(loggerOptions("test")).toBe(false);
  });

  it("redacts secrets and tags the service", () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const options = loggerOptions("production");
    if (options === false) throw new Error("expected logger options");
    const app = Fastify({ logger: { ...options, stream } });

    app.log.info(
      {
        req: { headers: { cookie: "s=secret-cookie", "x-internal-token": "secret-token" } },
        body: { password: "secret-password" },
      },
      "auth.login_failed",
    );

    const [line] = lines;
    expect(line).toBeDefined();
    const parsed = JSON.parse(line ?? "{}") as Record<string, unknown>;
    expect(parsed.service).toBe("backend");
    expect(parsed.event).toBe("auth.login_failed");
    expect(parsed.ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+07:00$/);
    expect(line).not.toContain("secret-cookie");
    expect(line).not.toContain("secret-token");
    expect(line).not.toContain("secret-password");
  });
});

describe("request ID forwarding", () => {
  it("adds X-Request-ID to ai-services calls made inside a request", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 404 }));
    const client = createAiServicesChatClient("http://127.0.0.1:8000", "token");

    await requestStore.run({ requestId: VALID }, () => client.sourceRows("w", "a"));

    const init = fetch.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("X-Request-ID")).toBe(VALID);
  });

  it("sends no X-Request-ID outside a request", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 404 }));
    const client = createAiServicesChatClient("http://127.0.0.1:8000", "token");

    await client.sourceRows("w", "a");

    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).has("X-Request-ID")).toBe(false);
  });
});
