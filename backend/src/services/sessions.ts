import { createHash } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";

import type { components } from "@shopilot/api-types";

import { createDrizzleClient } from "../db/client.ts";
import { sessions, users, workspaces } from "../db/schema.ts";

export type SessionRole = components["schemas"]["Me"]["user"]["role"];

export interface SessionContext {
  userId: string;
  workspaceId: string;
  role: SessionRole;
}

declare module "fastify" {
  interface FastifyRequest {
    session: SessionContext | null;
  }
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function findSession(pool: Pool, token: string | undefined): Promise<SessionContext | null> {
  if (!token) return null;

  const database = createDrizzleClient(pool);
  const now = new Date();
  const [session] = await database
    .select({
      sessionId: sessions.id,
      userId: users.id,
      workspaceId: workspaces.id,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(workspaces, eq(workspaces.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashSessionToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!session) return null;

  await database
    .update(sessions)
    .set({ lastSeenAt: now })
    .where(
      and(
        eq(sessions.id, session.sessionId),
        lte(sessions.lastSeenAt, new Date(now.getTime() - 60_000)),
        gt(sessions.expiresAt, now),
      ),
    );

  return {
    userId: session.userId,
    workspaceId: session.workspaceId,
    role: session.role,
  };
}

export function requireSession(
  pool: Pool,
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async function requireSessionHook(request, reply) {
    const token = request.cookies.shopilot_session;
    const session = await findSession(pool, token);
    if (!session) {
      reply.code(401).send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
      return;
    }
    request.session = session;
    request.log = request.log.child({ workspace_id: session.workspaceId });
  };
}
