import Fastify, { type FastifyInstance } from "fastify";

import { createAiServicesClient } from "./clients/ai-services.ts";
import type { AppConfig } from "./config.ts";
import { createPool } from "./db/client.ts";
import { registerHealthRoutes } from "./routes/health.ts";
import { registerDataProxyRoutes } from "./routes/data-proxy.ts";
import { createAiServicesProxyClient } from "./clients/ai-services.ts";

export async function buildApp(config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({ logger: config.NODE_ENV !== "test" });
  const database = createPool(config.DATABASE_URL);
  const aiServices = createAiServicesClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN);

  app.addHook("onClose", async () => database.end());
  await registerHealthRoutes(app, { database, aiServices });
  await registerDataProxyRoutes(app, {
    config,
    aiServices: createAiServicesProxyClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN),
  });
  return app;
}
