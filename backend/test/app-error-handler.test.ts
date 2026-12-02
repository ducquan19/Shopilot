import { Writable } from "node:stream";

import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { registerErrorHandler } from "../src/app.ts";

let app: FastifyInstance;

beforeEach(() => {
  app = Fastify({ logger: false });
  registerErrorHandler(app);
  app.post("/internal-error", async (request) => {
    throw new Error(`database failure: SQL private_query; request=${JSON.stringify(request.body)}`);
  });
  app.post("/handled-error", async (_request, reply) => {
    return reply.code(401).send({
      code: "UNAUTHORIZED",
      message: "Vui lòng đăng nhập để tiếp tục",
    });
  });
  app.post("/malformed-json", async (request) => request.body);
});

afterEach(async () => {
  await app.close();
});

describe("app error handler", () => {
  it("returns a generic INTERNAL_ERROR for unhandled failures without exposing technical or request details", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/internal-error",
      payload: { email: "private@example.com", password: "private-password" },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      code: "INTERNAL_ERROR",
      message: "Dịch vụ tạm thời chưa sẵn sàng",
    });
    expect(response.body).not.toContain("database failure");
    expect(response.body).not.toContain("SQL private_query");
    expect(response.body).not.toContain("private@example.com");
    expect(response.body).not.toContain("private-password");
  });

  it("preserves the VALIDATION_ERROR response for malformed JSON", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/malformed-json",
      headers: { "content-type": "application/json" },
      payload: '{"private":"payload"',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      code: "VALIDATION_ERROR",
      message: "Dữ liệu không hợp lệ",
      details: [{ field: "body", message: "Dữ liệu gửi lên không hợp lệ" }],
    });
    expect(response.body).not.toContain("private");
  });

  it("does not alter errors explicitly returned by routes", async () => {
    const response = await app.inject({ method: "POST", url: "/handled-error" });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      code: "UNAUTHORIZED",
      message: "Vui lòng đăng nhập để tiếp tục",
    });
  });
});

describe("app error handler logging", () => {
  it("logs one `error` line with the type and frames, never the message or request data", async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const logged = Fastify({ logger: { level: "info", stream, messageKey: "event" } });
    registerErrorHandler(logged);
    logged.post("/boom", async (request) => {
      throw new TypeError(`bad row ${JSON.stringify(request.body)}`);
    });

    await logged.inject({
      method: "POST",
      url: "/boom",
      payload: { email: "private@example.com" },
    });
    await logged.close();

    const errors = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((line) => line.event === "error");
    expect(errors).toHaveLength(1);
    expect(errors[0]?.error_type).toBe("TypeError");
    expect(typeof errors[0]?.stack).toBe("string");
    expect(lines.join("")).not.toContain("private@example.com");
  });
});
