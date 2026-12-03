import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

import type { components } from "@shopilot/api-types";

import type { AiServicesWorkspaceClient } from "../clients/ai-services.ts";
import type { AppConfig } from "../config.ts";
import { createDrizzleClient } from "../db/client.ts";
import { sessions, users, workspaces } from "../db/schema.ts";
import { hashPassword, verifyPassword } from "../services/passwords.ts";
import { insertSampleConversations } from "../services/sample-conversations.ts";
import { hashSessionToken } from "../services/sessions.ts";
import { emailHash } from "../lib/logger.ts";
import { type RateLimiter, sendTooManyRequests } from "../lib/rate-limit.ts";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** A temporary workspace is deleted after 7 days of inactivity (specs/user-roles.md). */
const TEMPORARY_WORKSPACE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEMO_WORKSPACE_NAME = "Shop mẫu";
const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

type Credentials = components["schemas"]["Credentials"];
type Me = components["schemas"]["Me"];

const credentialsSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});

interface AuthDependencies {
  pool: Pool;
  aiServices: AiServicesWorkspaceClient;
  config: AppConfig;
  rateLimiter: RateLimiter;
}

function validationDetails(error: z.ZodError): Array<{ field: string; message: string }> {
  return error.issues.map((issue) => {
    const field = issue.path[0] === "password" ? "password" : "email";
    return {
      field,
      message: field === "password" ? "Mật khẩu phải có từ 8 đến 128 ký tự" : "Email không hợp lệ",
    };
  });
}

function parseCredentials(
  body: unknown,
):
  | { success: true; data: Credentials }
  | { success: false; details: Array<{ field: string; message: string }> } {
  const result = credentialsSchema.safeParse(body);
  return result.success
    ? { success: true, data: result.data }
    : { success: false, details: validationDetails(result.error) };
}

function errorResponse(
  code: "VALIDATION_ERROR" | "EMAIL_TAKEN" | "INVALID_CREDENTIALS" | "INTERNAL_ERROR",
  message: string,
) {
  return { code, message };
}

function makeMe(
  user: { id: string; email: string; role: "owner" | "demo" },
  workspace: {
    id: string;
    name: string;
    isTemporary: boolean;
    expiresAt: Date | null;
  },
  isEmpty: boolean,
): Me {
  return {
    // Demo users have no email of their own (contracts: `User.email` is null for them).
    user: { ...user, email: user.role === "demo" ? null : user.email },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      isTemporary: workspace.isTemporary,
      expiresAt: workspace.expiresAt?.toISOString() ?? null,
      isEmpty,
    },
  };
}

export function sessionCookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  };
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isDemoAccount(config: AppConfig, credentials: Credentials): boolean {
  return (
    config.DEMO_EMAIL !== undefined &&
    config.DEMO_PASSWORD !== undefined &&
    credentials.email.toLowerCase() === config.DEMO_EMAIL.toLowerCase() &&
    sameSecret(credentials.password, config.DEMO_PASSWORD)
  );
}

function isEmailTaken(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;
  while (typeof current === "object" && current !== null && !seen.has(current)) {
    seen.add(current);
    if (
      "code" in current &&
      current.code === "23505" &&
      "constraint" in current &&
      current.constraint === "users_email_unique"
    ) {
      return true;
    }
    current = "cause" in current ? current.cause : null;
  }
  return false;
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  dependencies: AuthDependencies,
): Promise<void> {
  const database = createDrizzleClient(dependencies.pool);

  /**
   * A new demo user with a temporary workspace copied from the sample (F02). The database rows
   * are rolled back when ai-services cannot prepare the workspace.
   */
  async function startDemo(): Promise<{ me: Me; sessionToken: string }> {
    const sessionToken = randomBytes(32).toString("base64url");
    const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
    const result = await database.transaction(async (transaction) => {
      const [user] = await transaction
        .insert(users)
        .values({ email: `demo-${randomUUID()}@demo.invalid`, passwordHash, role: "demo" })
        .returning({ id: users.id, email: users.email, role: users.role });
      if (!user) throw new Error("USER_INSERT_FAILED");
      const [workspace] = await transaction
        .insert(workspaces)
        .values({
          userId: user.id,
          name: DEMO_WORKSPACE_NAME,
          isTemporary: true,
          expiresAt: new Date(Date.now() + TEMPORARY_WORKSPACE_TTL_MS),
        })
        .returning({
          id: workspaces.id,
          name: workspaces.name,
          isTemporary: workspaces.isTemporary,
          expiresAt: workspaces.expiresAt,
        });
      if (!workspace) throw new Error("WORKSPACE_INSERT_FAILED");
      await transaction.insert(sessions).values({
        tokenHash: hashSessionToken(sessionToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      });
      await dependencies.aiServices.initializeWorkspace(workspace.id);
      const cloned = await dependencies.aiServices.cloneSample(workspace.id);
      if (cloned.status !== "cloned") throw new Error("DEMO_WORKSPACE_NOT_EMPTY");
      await insertSampleConversations(transaction, workspace.id, cloned.conversations);
      return { user, workspace };
    });
    return { me: makeMe(result.user, result.workspace, false), sessionToken };
  }

  app.post("/api/v1/auth/demo", async (request, reply) => {
    const decision = dependencies.rateLimiter.hit("demo_ip", request.ip);
    if (!decision.allowed) return sendTooManyRequests(request, reply, "demo_ip", decision);
    try {
      const { me, sessionToken } = await startDemo();
      reply.setCookie("shopilot_session", sessionToken, sessionCookieOptions(dependencies.config));
      return reply.code(201).send(me);
    } catch {
      request.log.error("Demo sign-in failed; database transaction was rolled back");
      return reply
        .code(500)
        .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
    }
  });

  app.post("/api/v1/auth/signup", async (request, reply) => {
    const decision = dependencies.rateLimiter.hit("signup_ip", request.ip);
    if (!decision.allowed) return sendTooManyRequests(request, reply, "signup_ip", decision);
    const credentials = parseCredentials(request.body);
    if (!credentials.success) {
      return reply.code(400).send({
        ...errorResponse("VALIDATION_ERROR", "Dữ liệu không hợp lệ"),
        details: credentials.details,
      });
    }

    const { email, password } = credentials.data;
    const passwordHash = await hashPassword(password);
    const sessionToken = randomBytes(32).toString("base64url");
    const workspaceName = email.slice(0, email.lastIndexOf("@"));

    try {
      const result = await database.transaction(async (transaction) => {
        const [user] = await transaction
          .insert(users)
          .values({ email, passwordHash, role: "owner" })
          .returning({ id: users.id, email: users.email, role: users.role });
        if (!user) throw new Error("USER_INSERT_FAILED");

        const [workspace] = await transaction
          .insert(workspaces)
          .values({ userId: user.id, name: workspaceName, isTemporary: false })
          .returning({
            id: workspaces.id,
            name: workspaces.name,
            isTemporary: workspaces.isTemporary,
            expiresAt: workspaces.expiresAt,
          });
        if (!workspace) throw new Error("WORKSPACE_INSERT_FAILED");

        await transaction.insert(sessions).values({
          tokenHash: hashSessionToken(sessionToken),
          userId: user.id,
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        });

        await dependencies.aiServices.initializeWorkspace(workspace.id);
        return { user, workspace };
      });

      reply.setCookie("shopilot_session", sessionToken, sessionCookieOptions(dependencies.config));
      return reply.code(201).send(makeMe(result.user, result.workspace, true));
    } catch (error) {
      if (isEmailTaken(error)) {
        return reply.code(409).send(errorResponse("EMAIL_TAKEN", "Email đã được sử dụng"));
      }
      request.log.error("Signup failed; database transaction was rolled back");
      return reply
        .code(500)
        .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
    }
  });

  app.post("/api/v1/auth/login", async (request, reply) => {
    const credentials = parseCredentials(request.body);
    if (!credentials.success) {
      return reply.code(400).send({
        ...errorResponse("VALIDATION_ERROR", "Dữ liệu không hợp lệ"),
        details: credentials.details,
      });
    }

    // specs/domains.md §11: a locked email + IP is refused before the user or password is read.
    const { rateLimiter } = dependencies;
    const failKey = `${request.ip}|${credentials.data.email.trim().toLowerCase()}`;
    const lock = rateLimiter.peek("login_fail", failKey);
    if (!lock.allowed) {
      request.log.info(
        { email_hash: emailHash(credentials.data.email), ip: request.ip },
        "auth.locked",
      );
      return sendTooManyRequests(request, reply, "login_fail", lock);
    }
    const attempt = rateLimiter.hit("login_ip", request.ip);
    if (!attempt.allowed) return sendTooManyRequests(request, reply, "login_ip", attempt);

    // The fixed demo account gets a new temporary workspace on each sign-in (F02).
    if (isDemoAccount(dependencies.config, credentials.data)) {
      try {
        const { me, sessionToken } = await startDemo();
        reply.setCookie(
          "shopilot_session",
          sessionToken,
          sessionCookieOptions(dependencies.config),
        );
        return reply.code(200).send(me);
      } catch {
        request.log.error("Demo account sign-in failed; database transaction was rolled back");
        return reply
          .code(500)
          .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
      }
    }

    const [user] = await database
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.email, credentials.data.email))
      .limit(1);

    if (!user || !(await verifyPassword(user.passwordHash, credentials.data.password))) {
      request.log.info(
        { email_hash: emailHash(credentials.data.email), ip: request.ip },
        "auth.login_failed",
      );
      rateLimiter.hit("login_fail", failKey);
      return reply
        .code(401)
        .send(errorResponse("INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng"));
    }

    const [workspace] = await database
      .select({
        id: workspaces.id,
        name: workspaces.name,
        isTemporary: workspaces.isTemporary,
        expiresAt: workspaces.expiresAt,
      })
      .from(workspaces)
      .where(eq(workspaces.userId, user.id))
      .limit(1);

    if (!workspace) {
      request.log.error("Login failed because the account has no workspace");
      return reply
        .code(500)
        .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
    }

    let isEmpty: boolean;
    try {
      isEmpty = await dependencies.aiServices.workspaceIsEmpty(workspace.id);
    } catch {
      request.log.error("Login failed because workspace status is unavailable");
      return reply
        .code(500)
        .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
    }

    const sessionToken = randomBytes(32).toString("base64url");
    await database.insert(sessions).values({
      tokenHash: hashSessionToken(sessionToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    rateLimiter.reset("login_fail", failKey);
    reply.setCookie("shopilot_session", sessionToken, sessionCookieOptions(dependencies.config));
    return reply
      .code(200)
      .send(makeMe({ id: user.id, email: user.email, role: user.role }, workspace, isEmpty));
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const session = request.session;
    const token = request.cookies.shopilot_session;
    if (!session || !token) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    await database
      .delete(sessions)
      .where(
        and(eq(sessions.tokenHash, hashSessionToken(token)), eq(sessions.userId, session.userId)),
      );
    reply.clearCookie("shopilot_session", {
      httpOnly: true,
      sameSite: "lax",
      secure: dependencies.config.NODE_ENV === "production",
      path: "/",
    });
    return reply.code(204).send();
  });

  app.get("/api/v1/me", async (request, reply) => {
    const session = request.session;
    if (!session) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }
    const [current] = await database
      .select({
        userId: users.id,
        email: users.email,
        role: users.role,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        isTemporary: workspaces.isTemporary,
        expiresAt: workspaces.expiresAt,
      })
      .from(users)
      .innerJoin(workspaces, eq(workspaces.userId, users.id))
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!current) {
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "Vui lòng đăng nhập để tiếp tục" });
    }

    try {
      const isEmpty = await dependencies.aiServices.workspaceIsEmpty(current.workspaceId);
      return reply.code(200).send(
        makeMe(
          { id: current.userId, email: current.email, role: current.role },
          {
            id: current.workspaceId,
            name: current.workspaceName,
            isTemporary: current.isTemporary,
            expiresAt: current.expiresAt,
          },
          isEmpty,
        ),
      );
    } catch {
      request.log.error("Could not read current workspace status");
      return reply
        .code(500)
        .send(errorResponse("INTERNAL_ERROR", "Dịch vụ tạm thời chưa sẵn sàng"));
    }
  });
}
