import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";

import {
  createAiServicesClient,
  createAiServicesProxyClient,
  type AiServicesWorkspaceClient,
} from "./clients/ai-services.ts";
import {
  type AiServicesChatClient,
  createAiServicesChatClient,
} from "./clients/ai-services-chat.ts";
import type { AppConfig } from "./config.ts";
import { createPool } from "./db/client.ts";
import { registerAuthRoutes } from "./routes/auth.ts";
import { registerHealthRoutes } from "./routes/health.ts";
import { registerConversationRoutes } from "./routes/conversations.ts";
import { registerDataProxyRoutes } from "./routes/data-proxy.ts";
import { registerWorkspaceRoutes } from "./routes/workspace.ts";
import { loggerOptions } from "./lib/logger.ts";
import { requestIdFrom, requestStore } from "./lib/request-context.ts";
import { requireSession } from "./services/sessions.ts";

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, _request, reply) => {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "FST_ERR_CTP_INVALID_JSON_BODY"
    ) {
      return reply.code(400).send({
        code: "VALIDATION_ERROR",
        message: "Dữ liệu không hợp lệ",
        details: [{ field: "body", message: "Dữ liệu gửi lên không hợp lệ" }],
      });
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "FST_ERR_CTP_BODY_TOO_LARGE"
    ) {
      return reply.code(413).send({ code: "VALIDATION_ERROR", message: "Dữ liệu không hợp lệ" });
    }
    return reply.code(500).send({
      code: "INTERNAL_ERROR",
      message: "Dịch vụ tạm thời chưa sẵn sàng",
    });
  });
}

function allowEmptyJsonForLogout(app: FastifyInstance): void {
  const defaultJsonParser = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
    const path = request.url.split("?", 1)[0] ?? "";
    const rawBody = typeof body === "string" ? body : body.toString("utf8");
    if (request.method === "POST" && path === "/api/v1/auth/logout" && rawBody.length === 0) {
      done(null, undefined);
      return;
    }
    defaultJsonParser(request, rawBody, done);
  });
}

export async function buildApp(
  config: AppConfig,
  overrides: { aiServices?: AiServicesWorkspaceClient; chat?: AiServicesChatClient } = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: loggerOptions(config.NODE_ENV),
    genReqId: (request) => requestIdFrom(request.headers["x-request-id"]),
    requestIdLogLabel: "request_id",
    disableRequestLogging: true,
    // JSON bodies are small; uploads are streamed by the data proxy's own parser.
    bodyLimit: 65_536,
    // Only Caddy reaches the backend (infra/docker-compose.prod.yml publishes no backend port).
    trustProxy: true,
  });
  const database = createPool(config.DATABASE_URL);
  const aiServices =
    overrides.aiServices ?? createAiServicesClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN);
  const requireCurrentSession = requireSession(database);

  await app.register(cookie);
  allowEmptyJsonForLogout(app);
  app.decorateRequest("session", null);
  app.addHook("onClose", async () => database.end());
  app.addHook("onRequest", async (request, reply) => {
    requestStore.enterWith({ requestId: request.id });
    void reply.header("X-Request-ID", request.id);
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        route: request.routeOptions.url ?? request.url.split("?", 1)[0],
        status: reply.statusCode,
        ms: Math.round(reply.elapsedTime),
      },
      "http.request",
    );
  });
  app.addHook("onRequest", async (request, reply) => {
    const path = request.url.split("?", 1)[0] ?? "";
    if (
      !path.startsWith("/api/v1/") ||
      path === "/api/v1/auth/signup" ||
      path === "/api/v1/auth/login" ||
      path === "/api/v1/auth/demo"
    ) {
      return;
    }
    return requireCurrentSession(request, reply);
  });
  registerErrorHandler(app);
  await registerHealthRoutes(app, { database, aiServices });
  await registerAuthRoutes(app, { pool: database, aiServices, config });
  await registerConversationRoutes(app, {
    pool: database,
    chat:
      overrides.chat ?? createAiServicesChatClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN),
  });
  await registerWorkspaceRoutes(app, {
    pool: database,
    aiServices,
    secureCookies: config.NODE_ENV === "production",
  });
  await registerDataProxyRoutes(app, {
    aiServices: createAiServicesProxyClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN),
  });
  return app;
}
