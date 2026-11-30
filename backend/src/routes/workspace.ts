import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import type { components } from "@shopilot/api-types";

import type { AiServicesWorkspaceClient } from "../clients/ai-services.ts";
import { createDrizzleClient } from "../db/client.ts";
import { workspaces } from "../db/schema.ts";

type Workspace = components["schemas"]["Workspace"];

interface WorkspaceDependencies {
  pool: Pool;
  aiServices: AiServicesWorkspaceClient;
}

/** Workspace actions that are not proxied data endpoints. */
export async function registerWorkspaceRoutes(
  app: FastifyInstance,
  dependencies: WorkspaceDependencies,
): Promise<void> {
  const database = createDrizzleClient(dependencies.pool);

  // "Dùng dữ liệu mẫu": copy the sample into the empty workspace of the signed-in user (F02).
  app.post("/api/v1/workspace/sample-data", async (request, reply) => {
    const session = request.session;
    if (!session) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    let result: "cloned" | "not_empty";
    try {
      result = await dependencies.aiServices.cloneSample(session.workspaceId);
    } catch {
      request.log.error("Sample data could not be copied into the workspace");
      return reply
        .code(500)
        .send({ code: "INTERNAL_ERROR", message: "Dịch vụ tạm thời chưa sẵn sàng" });
    }
    if (result === "not_empty") {
      return reply
        .code(409)
        .send({ code: "WORKSPACE_NOT_EMPTY", message: "Workspace đã có dữ liệu" });
    }
    const [workspace] = await database
      .select({
        id: workspaces.id,
        name: workspaces.name,
        isTemporary: workspaces.isTemporary,
        expiresAt: workspaces.expiresAt,
      })
      .from(workspaces)
      .where(eq(workspaces.id, session.workspaceId))
      .limit(1);
    if (!workspace) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    const body: Workspace = {
      id: workspace.id,
      name: workspace.name,
      isTemporary: workspace.isTemporary,
      expiresAt: workspace.expiresAt?.toISOString() ?? null,
      isEmpty: false,
    };
    return reply.code(201).send(body);
  });
}
