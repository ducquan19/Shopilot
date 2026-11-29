import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import type { AiServicesHealthClient } from "../clients/ai-services.ts";

interface HealthDependencies {
  database: Pick<Pool, "query">;
  aiServices: AiServicesHealthClient;
}

export async function registerHealthRoutes(
  app: FastifyInstance,
  dependencies: HealthDependencies,
): Promise<void> {
  app.get("/api/health", async (_request, reply) => {
    let databaseReady = false;
    try {
      await dependencies.database.query("SELECT 1");
      databaseReady = true;
    } catch {
      // The public health response deliberately does not expose dependency errors.
    }

    const aiServicesReady = await dependencies.aiServices.checkHealth();
    if (!databaseReady || !aiServicesReady) {
      return reply.code(503).send({
        code: "INTERNAL_ERROR",
        message: "Dịch vụ tạm thời chưa sẵn sàng",
      });
    }
    return reply.code(200).send({ status: "ok" as const });
  });
}
