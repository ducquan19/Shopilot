import type { FastifyInstance } from "fastify";
import type { paths } from "@shopilot/api-types";

import type { AiServicesProxyClient } from "../clients/ai-services.ts";
import type { AppConfig } from "../config.ts";

const multipartForwards = new WeakMap<object, Promise<Response>>();

export const dataPaths = [
  "/api/v1/imports",
  "/api/v1/imports/{batchId}",
  "/api/v1/imports/{batchId}/confirm",
  "/api/v1/tables",
  "/api/v1/tables/{tableId}/rows",
  "/api/v1/product-groups",
  "/api/v1/product-groups/{groupId}/accept",
  "/api/v1/product-groups/{groupId}/reject",
  "/api/v1/product-groups/{groupId}",
  "/api/v1/overview",
  "/api/v1/recommendations",
  "/api/v1/recommendations/{recommendationId}/feedback",
  "/api/v1/chat/suggestions",
] as const satisfies readonly (keyof paths)[];

const allowedMethods: Record<(typeof dataPaths)[number], readonly string[]> = {
  "/api/v1/imports": ["GET", "POST"],
  "/api/v1/imports/{batchId}": ["GET", "DELETE"],
  "/api/v1/imports/{batchId}/confirm": ["POST"],
  "/api/v1/tables": ["GET"],
  "/api/v1/tables/{tableId}/rows": ["GET"],
  "/api/v1/product-groups": ["GET"],
  "/api/v1/product-groups/{groupId}/accept": ["POST"],
  "/api/v1/product-groups/{groupId}/reject": ["POST"],
  "/api/v1/product-groups/{groupId}": ["DELETE"],
  "/api/v1/overview": ["GET"],
  "/api/v1/recommendations": ["GET"],
  "/api/v1/recommendations/{recommendationId}/feedback": ["PUT"],
  "/api/v1/chat/suggestions": ["GET"],
};

function matchesPath(template: string, path: string): boolean {
  const expression = new RegExp(`^${template.replaceAll(/\{[^/]+\}/g, "[^/]+")}$`);
  return expression.test(path);
}

function errorReply(reply: { code(status: number): { send(body: unknown): unknown } }): unknown {
  return reply
    .code(500)
    .send({ code: "INTERNAL_ERROR", message: "Dịch vụ tạm thời chưa sẵn sàng" });
}

function requireSession(
  request: { headers: Record<string, string | string[] | undefined> },
  config: AppConfig,
): { workspaceId: string } | undefined {
  // Temporary SHP-027 bridge until SHP-004 supplies the real cookie-backed session hook.
  if (config.NODE_ENV !== "development") return undefined;
  const workspaceId = request.headers["x-dev-workspace-id"];
  if (
    typeof workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)
  ) {
    return undefined;
  }
  return { workspaceId };
}

function proxyHeaders(request: {
  headers: Record<string, string | string[] | undefined>;
}): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (
      typeof value === "string" &&
      !["host", "content-length", "connection"].includes(name.toLowerCase())
    ) {
      headers.set(name, value);
    }
  }
  return headers;
}

export async function registerDataProxyRoutes(
  app: FastifyInstance,
  dependencies: { aiServices: AiServicesProxyClient; config: AppConfig },
): Promise<void> {
  if (!app.hasContentTypeParser("multipart/form-data")) {
    app.addContentTypeParser(
      "multipart/form-data",
      { bodyLimit: 220 * 1024 * 1024 },
      (_request, _payload, done) => done(null, undefined),
    );
  }
  app.addHook("onRequest", async (request) => {
    const path = request.url.split("?", 1)[0] ?? "";
    if (request.method.toUpperCase() !== "POST" || path !== "/api/v1/imports") return;
    const session = requireSession(request, dependencies.config);
    if (!session) return;
    const forwarding = dependencies.aiServices.forward({
      method: "POST",
      url: request.url,
      headers: proxyHeaders(request),
      body: request.raw,
      path,
      workspaceId: session.workspaceId,
      timeoutMs: 60_000,
      upload: true,
    });
    void forwarding.catch(() => undefined);
    multipartForwards.set(request, forwarding);
  });
  app.all("/api/v1/*", async (request, reply) => {
    const method = request.method.toUpperCase();
    const path = request.url.split("?", 1)[0] ?? "";
    const template = dataPaths.find((candidate) => matchesPath(candidate, path));
    if (!template || !allowedMethods[template].includes(method)) {
      return reply.code(404).send({ code: "NOT_FOUND", message: "Không tìm thấy tài nguyên" });
    }

    const session = requireSession(request, dependencies.config);
    if (!session) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }

    const upload = method === "POST" && path === "/api/v1/imports";
    try {
      const upstream = upload
        ? await multipartForwards.get(request)
        : await dependencies.aiServices.forward({
            method,
            url: request.url,
            headers: proxyHeaders(request),
            ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
            path,
            workspaceId: session.workspaceId,
            timeoutMs: 30_000,
            upload: false,
          });
      if (!upstream) return errorReply(reply);
      if (upstream.status >= 500) return errorReply(reply);
      upstream.headers.forEach((value, name) => {
        if (
          !new Set(["transfer-encoding", "connection", "content-encoding"]).has(name.toLowerCase())
        ) {
          reply.header(name, value);
        }
      });
      const responseBody =
        upstream.status === 204 || upstream.status === 304
          ? undefined
          : Buffer.from(await upstream.arrayBuffer());
      return reply.code(upstream.status).send(responseBody);
    } catch {
      return errorReply(reply);
    }
  });
}
