import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import { Readable } from "node:stream";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";

import { createAiServicesProxyClient } from "../src/clients/ai-services.ts";
import type { AppConfig } from "../src/config.ts";
import { RateLimiter } from "../src/lib/rate-limit.ts";
import { dataPaths, registerDataProxyRoutes } from "../src/routes/data-proxy.ts";

const workspaceId = "1c8d7461-84ee-421c-884c-fc7bdf7c7f77";
const config: AppConfig = {
  PORT: 3001,
  HOST: "127.0.0.1",
  DATABASE_URL: "postgresql://unused:unused@localhost/unused",
  AI_SERVICES_URL: "http://127.0.0.1",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "development",
};
const testSession = {
  userId: "26f78f6c-4c0a-48a8-93a4-d9e82c315fb7",
  workspaceId,
  role: "owner" as const,
};

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

async function startFakeAi(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Fake ai-services did not bind a TCP port");
  return `http://127.0.0.1:${address.port}`;
}

async function makeApp(baseUrl: string, authenticated = true) {
  const app = Fastify();
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (request) => {
    request.session = authenticated ? testSession : null;
  });
  await registerDataProxyRoutes(app, {
    aiServices: createAiServicesProxyClient(baseUrl, config.INTERNAL_TOKEN),
    rateLimiter: new RateLimiter(),
  });
  return app;
}

async function startMemoryBackend(
  aiServicesUrl: string,
): Promise<{ port: number; child: ChildProcess }> {
  const fixturePath = fileURLToPath(new URL("./proxy-memory-server.ts", import.meta.url));
  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", fixturePath, aiServicesUrl],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  return new Promise((resolve, reject) => {
    child.stdout?.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const portLine = output.split("\n", 1)[0];
      const port = Number(portLine);
      if (portLine && Number.isInteger(port) && port > 0) resolve({ port, child });
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.once("error", reject);
    child.once("exit", (code) =>
      reject(new Error(`Proxy memory server exited (${code}): ${output}`)),
    );
  });
}

describe("data proxy", () => {
  it("keeps the registered paths aligned with every contract operation tagged data", async () => {
    const contract = await readFile(
      new URL("../../contracts/openapi.yaml", import.meta.url),
      "utf8",
    );
    const publicPaths = contract.split("\n  /api/v1/");
    const taggedPaths = publicPaths.slice(1).flatMap((section) => {
      const [pathTail, ...bodyLines] = section.split("\n");
      const path = `/api/v1/${pathTail?.replace(/:$/, "") ?? ""}`;
      const operations: string[] = [];
      let operation = "";
      for (const line of bodyLines ?? []) {
        const method = /^    (get|post|put|delete|patch):$/.exec(line)?.[1];
        if (method) operation = method;
        if (line.trim() === "tags: [data]") operations.push(`${path} ${operation}`);
      }
      return operations;
    });
    const registered = dataPaths.flatMap((path) => {
      const methods: Record<string, string[]> = {
        "/api/v1/imports": ["get", "post"],
        "/api/v1/imports/{batchId}": ["get", "delete"],
        "/api/v1/imports/{batchId}/confirm": ["post"],
        "/api/v1/tables": ["get"],
        "/api/v1/tables/{tableId}/rows": ["get"],
        "/api/v1/product-groups": ["get"],
        "/api/v1/product-groups/{groupId}/accept": ["post"],
        "/api/v1/product-groups/{groupId}/reject": ["post"],
        "/api/v1/product-groups/{groupId}": ["delete"],
        "/api/v1/rules": ["get"],
        "/api/v1/rules/{ruleId}": ["patch", "delete"],
        "/api/v1/overview": ["get"],
        "/api/v1/recommendations": ["get"],
        "/api/v1/recommendations/{recommendationId}/feedback": ["put"],
        "/api/v1/chat/suggestions": ["get"],
      };
      return (methods[path] ?? []).map((method) => `${path} ${method}`);
    });
    expect([...registered].sort()).toEqual([...taggedPaths].sort());
  });

  it("proxies query, JSON, auth token and upstream error bodies without changing status", async () => {
    let received: {
      url?: string;
      method?: string;
      token?: string;
      cookie?: string;
      body?: string;
    } = {};
    const baseUrl = await startFakeAi((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        received = {
          url: request.url,
          method: request.method,
          token: Array.isArray(request.headers["x-internal-token"])
            ? request.headers["x-internal-token"][0]
            : request.headers["x-internal-token"],
          cookie: Array.isArray(request.headers.cookie)
            ? request.headers.cookie[0]
            : request.headers.cookie,
          body: Buffer.concat(chunks).toString("utf8"),
        };
        response.writeHead(409, { "content-type": "application/json" });
        response.end('{"code":"INVALID_BATCH_STATUS","message":"Sai trạng thái"}');
      });
    });
    const app = await makeApp(baseUrl);
    try {
      const result = await app.inject({
        method: "POST",
        url: "/api/v1/imports/abc/confirm?keep=1",
        headers: { cookie: "shopilot_session=must-not-be-forwarded" },
        payload: { tables: [] },
      });
      expect(received).toEqual({
        url: `/internal/v1/workspaces/${workspaceId}/imports/abc/confirm?keep=1`,
        method: "POST",
        token: config.INTERNAL_TOKEN,
        cookie: undefined,
        body: '{"tables":[]}',
      });
      expect(result.statusCode).toBe(409);
      expect(result.json()).toEqual({ code: "INVALID_BATCH_STATUS", message: "Sai trạng thái" });
    } finally {
      await app.close();
    }
  });

  it("forwards GET queries and DELETE methods to their mapped internal paths", async () => {
    const received: Array<{ method: string | undefined; url: string | undefined }> = [];
    const baseUrl = await startFakeAi((request, response) => {
      received.push({ method: request.method, url: request.url });
      response.writeHead(request.method === "DELETE" ? 204 : 200);
      response.end();
    });
    const app = await makeApp(baseUrl);
    try {
      const getResponse = await app.inject({
        method: "GET",
        url: "/api/v1/overview?period=last_month",
      });
      const deleteResponse = await app.inject({
        method: "DELETE",
        url: "/api/v1/imports/batch-123",
      });
      expect(received).toEqual([
        { method: "GET", url: `/internal/v1/workspaces/${workspaceId}/overview?period=last_month` },
        { method: "DELETE", url: `/internal/v1/workspaces/${workspaceId}/imports/batch-123` },
      ]);
      expect(getResponse.statusCode).toBe(200);
      expect(deleteResponse.statusCode).toBe(204);
    } finally {
      await app.close();
    }
  });

  it("forwards workspace rule reads, PATCH bodies and deletes to the internal rules paths", async () => {
    const received: Array<{ method: string | undefined; url: string | undefined; body: string }> =
      [];
    const baseUrl = await startFakeAi((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        received.push({
          method: request.method,
          url: request.url,
          body: Buffer.concat(chunks).toString("utf8"),
        });
        if (request.method === "DELETE") {
          response.writeHead(204);
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "application/json" });
        response.end(request.method === "GET" ? "[]" : '{"id":"rule-1","option":"include"}');
      });
    });
    const app = await makeApp(baseUrl);
    try {
      const list = await app.inject({ method: "GET", url: "/api/v1/rules" });
      const patch = await app.inject({
        method: "PATCH",
        url: "/api/v1/rules/rule-1",
        payload: { option: "include" },
      });
      const remove = await app.inject({ method: "DELETE", url: "/api/v1/rules/rule-1" });
      expect(received).toEqual([
        { method: "GET", url: `/internal/v1/workspaces/${workspaceId}/rules`, body: "" },
        {
          method: "PATCH",
          url: `/internal/v1/workspaces/${workspaceId}/rules/rule-1`,
          body: '{"option":"include"}',
        },
        { method: "DELETE", url: `/internal/v1/workspaces/${workspaceId}/rules/rule-1`, body: "" },
      ]);
      expect(list.statusCode).toBe(200);
      expect(list.json()).toEqual([]);
      expect(patch.statusCode).toBe(200);
      expect(patch.json()).toEqual({ id: "rule-1", option: "include" });
      expect(remove.statusCode).toBe(204);
    } finally {
      await app.close();
    }
  });

  it("maps ai-services 5xx responses to a sanitized public error", async () => {
    const baseUrl = await startFakeAi((_request, response) => {
      response.writeHead(503, { "content-type": "application/json" });
      response.end('{"detail":"private upstream failure"}');
    });
    const app = await makeApp(baseUrl);
    try {
      const result = await app.inject({
        method: "GET",
        url: "/api/v1/overview",
      });
      expect(result.statusCode).toBe(500);
      expect(result.json()).toEqual({
        code: "INTERNAL_ERROR",
        message: "Dịch vụ tạm thời chưa sẵn sàng",
      });
      expect(result.body).not.toContain("private upstream failure");
    } finally {
      await app.close();
    }
  });

  it("does not contact ai-services without a valid workspace session", async () => {
    let contacted = false;
    const baseUrl = await startFakeAi((_request, response) => {
      contacted = true;
      response.end("{}");
    });
    const app = await makeApp(baseUrl, false);
    try {
      const result = await app.inject({ method: "GET", url: "/api/v1/overview" });
      expect(result.statusCode).toBe(401);
      expect(result.json().code).toBe("UNAUTHORIZED");
      expect(contacted).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("streams multipart uploads and sanitizes upstream 5xx responses", async () => {
    let receivedBytes = 0;
    let contentType = "";
    const baseUrl = await startFakeAi((request, response) => {
      contentType = request.headers["content-type"] ?? "";
      request.on("data", (chunk: Buffer) => {
        receivedBytes += chunk.length;
      });
      request.on("end", () => {
        response.writeHead(503, { "content-type": "application/json" });
        response.end('{"detail":"private upstream failure"}');
      });
    });
    const boundary = "shopilot-test-boundary";
    const fileSize = 20 * 1024 * 1024;
    const fileHeader = `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="sample.csv"\r\nContent-Type: text/csv\r\n\r\n`;
    const fileFooter = `\r\n--${boundary}--\r\n`;
    const backend = await startMemoryBackend(baseUrl);
    try {
      const warmupResponse = await fetch(`http://127.0.0.1:${backend.port}/api/v1/imports`, {
        method: "POST",
        headers: {
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        body: Readable.toWeb(Readable.from([Buffer.from("warmup")])) as ReadableStream<Uint8Array>,
        duplex: "half",
      });
      await warmupResponse.arrayBuffer();
      receivedBytes = 0;
      await fetch(`http://127.0.0.1:${backend.port}/__test/memory/arm`);
      async function* uploadChunks(): AsyncGenerator<Buffer> {
        yield Buffer.from(fileHeader);
        const chunk = Buffer.alloc(64 * 1024, "x");
        for (let sent = 0; sent < fileSize; sent += chunk.length) yield chunk;
        yield Buffer.from(fileFooter);
      }
      const body = Readable.toWeb(Readable.from(uploadChunks())) as ReadableStream<Uint8Array>;
      const uploadLength = Buffer.byteLength(fileHeader) + fileSize + Buffer.byteLength(fileFooter);
      const response = await fetch(`http://127.0.0.1:${backend.port}/api/v1/imports`, {
        method: "POST",
        headers: {
          "content-type": `multipart/form-data; boundary=${boundary}`,
          "content-length": String(uploadLength),
        },
        body,
        duplex: "half",
      });
      expect(receivedBytes).toBe(uploadLength);
      expect(contentType).toContain(`boundary=${boundary}`);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        code: "INTERNAL_ERROR",
        message: "Dịch vụ tạm thời chưa sẵn sàng",
      });
      const memoryResponse = await fetch(`http://127.0.0.1:${backend.port}/__test/memory`);
      const memory: unknown = await memoryResponse.json();
      if (
        typeof memory !== "object" ||
        memory === null ||
        !("peakRss" in memory) ||
        typeof memory.peakRss !== "number" ||
        !("baselineRss" in memory) ||
        typeof memory.baselineRss !== "number"
      ) {
        throw new Error("Proxy memory endpoint returned an invalid response");
      }
      // Streaming means growth well below the 20 MB file; the absolute RSS depends on the runner.
      expect(
        memory.peakRss - memory.baselineRss,
        `backend RSS baseline ${Math.round(memory.baselineRss / 1024 / 1024)} MB, peak ${Math.round(memory.peakRss / 1024 / 1024)} MB`,
      ).toBeLessThan(40 * 1024 * 1024);
    } finally {
      backend.child.kill();
    }
  });

  it("forwards an incoming multipart request through the public route", async () => {
    let receivedBytes = 0;
    const baseUrl = await startFakeAi((request, response) => {
      request.on("data", (chunk: Buffer) => {
        receivedBytes += chunk.length;
      });
      request.on("end", () => {
        response.writeHead(202, { "content-type": "application/json" });
        response.end('{"status":"accepted"}');
      });
    });
    const app = await makeApp(baseUrl);
    const boundary = "shopilot-route-boundary";
    const payload = `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="tiny.csv"\r\nContent-Type: text/csv\r\n\r\nvalue\r\n--${boundary}--\r\n`;
    try {
      const result = await app.inject({
        method: "POST",
        url: "/api/v1/imports",
        headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
        payload,
      });
      expect(receivedBytes).toBe(Buffer.byteLength(payload));
      expect(result.statusCode).toBe(202);
      expect(result.json()).toEqual({ status: "accepted" });
    } finally {
      await app.close();
    }
  });

  it("aborts a timed-out ai-services request without exposing the transport error", async () => {
    const baseUrl = await startFakeAi(() => undefined);
    const client = createAiServicesProxyClient(baseUrl, config.INTERNAL_TOKEN);
    await expect(
      client.forward({
        method: "GET",
        url: "/api/v1/overview",
        headers: new Headers(),
        path: "/api/v1/overview",
        workspaceId,
        timeoutMs: 20,
        upload: false,
      }),
    ).rejects.toThrow("AI_SERVICES_UNAVAILABLE");
  });
});
