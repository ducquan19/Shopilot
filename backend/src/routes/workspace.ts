import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import type { components } from "@shopilot/api-types";

import type { AiServicesWorkspaceClient, CloneSampleResult } from "../clients/ai-services.ts";
import { createDrizzleClient } from "../db/client.ts";
import { conversations, users, workspaces } from "../db/schema.ts";

type Workspace = components["schemas"]["Workspace"];

interface WorkspaceDependencies {
  pool: Pool;
  aiServices: AiServicesWorkspaceClient;
  secureCookies: boolean;
}

/** Workspace actions that are not proxied data endpoints. */
export async function registerWorkspaceRoutes(
  app: FastifyInstance,
  dependencies: WorkspaceDependencies,
): Promise<void> {
  const database = createDrizzleClient(dependencies.pool);

  /**
   * "Xóa workspace" (F06): all data, files, rules and groups go. The owner keeps the account with
   * a new empty workspace; a demo user is deleted and signed out.
   */
  app.delete("/api/v1/workspace", async (request, reply) => {
    const session = request.session;
    if (!session) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    const body: unknown = request.body;
    const confirmName =
      typeof body === "object" && body !== null && "confirmName" in body
        ? body.confirmName
        : undefined;
    const [workspace] = await database
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, session.workspaceId))
      .limit(1);
    if (!workspace) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    if (typeof confirmName !== "string" || confirmName !== workspace.name) {
      return reply
        .code(400)
        .send({ code: "CONFIRM_NAME_MISMATCH", message: "Tên workspace không khớp" });
    }
    try {
      await dependencies.aiServices.deleteWorkspace(session.workspaceId);
      if (session.role === "demo") {
        // Cascades to the workspace and every session of the demo user.
        await database.delete(users).where(eq(users.id, session.userId));
        reply.clearCookie("shopilot_session", {
          httpOnly: true,
          sameSite: "lax",
          secure: dependencies.secureCookies,
          path: "/",
        });
      } else {
        // Chat history goes too (F06); the owner keeps the account and an empty workspace.
        await database
          .delete(conversations)
          .where(eq(conversations.workspaceId, session.workspaceId));
        await dependencies.aiServices.initializeWorkspace(session.workspaceId);
      }
    } catch {
      request.log.error("Workspace deletion failed");
      return reply
        .code(500)
        .send({ code: "INTERNAL_ERROR", message: "Dịch vụ tạm thời chưa sẵn sàng" });
    }
    return reply.code(204).send();
  });

  // "Dùng dữ liệu mẫu": copy the sample into the empty workspace of the signed-in user (F02).
  app.post("/api/v1/workspace/sample-data", async (request, reply) => {
    const session = request.session;
    if (!session) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    let result: CloneSampleResult;
    try {
      result = await dependencies.aiServices.cloneSample(session.workspaceId);
    } catch {
      request.log.error("Sample data could not be copied into the workspace");
      return reply
        .code(500)
        .send({ code: "INTERNAL_ERROR", message: "Dịch vụ tạm thời chưa sẵn sàng" });
    }
    if (result.status === "not_empty") {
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
