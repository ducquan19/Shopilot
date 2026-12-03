import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";
import { runMigrations } from "../src/db/migrations.ts";
import { hashSessionToken } from "../src/services/sessions.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required; start the local Postgres service before testing backend.",
  );
}

const pool = new Pool({ connectionString: databaseUrl });
const config: AppConfig = {
  PORT: 3001,
  HOST: "127.0.0.1",
  DATABASE_URL: databaseUrl,
  AI_SERVICES_URL: "http://localhost:8000",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "test",
};

let initializeWorkspaceError = false;
let workspaceHasTables = false;
let initializedWorkspaceIds: string[] = [];
const appPromise = (async () => {
  await runMigrations(pool);
  return buildApp(config, {
    aiServices: {
      checkHealth: async () => true,
      initializeWorkspace: async (workspaceId) => {
        initializedWorkspaceIds.push(workspaceId);
        if (initializeWorkspaceError) throw new Error("mock ai-services failure");
      },
      workspaceIsEmpty: async () => !workspaceHasTables,
      cloneSample: async () => ({ status: "cloned", conversations: [] }),
      deleteWorkspace: async () => undefined,
    },
  });
})();
const testEmails: string[] = [];

function uniqueEmail(): string {
  const email = `auth-${randomUUID()}@example.com`;
  testEmails.push(email);
  return email;
}

function sessionCookie(response: {
  headers: { "set-cookie"?: string | string[] | undefined };
}): string {
  const header = response.headers["set-cookie"];
  const setCookie = Array.isArray(header) ? header[0] : header;
  const token = setCookie && /^shopilot_session=([^;]+)/.exec(setCookie)?.[1];
  if (!token) throw new Error("Response did not set a session cookie");
  return `shopilot_session=${token}`;
}

afterEach(async () => {
  initializeWorkspaceError = false;
  workspaceHasTables = false;
  initializedWorkspaceIds = [];
  if (testEmails.length > 0) {
    await pool.query("DELETE FROM users WHERE email = ANY($1::varchar[])", [testEmails.splice(0)]);
  }
});

afterAll(async () => {
  await (await appPromise).close();
  await pool.end();
});

describe("auth and sessions API", () => {
  it("signs up, initializes an empty workspace, and resolves GET /me from its cookie", async () => {
    const email = uniqueEmail();
    const password = "correct horse battery staple";
    const app = await appPromise;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password },
    });

    expect(signup.statusCode).toBe(201);
    expect(signup.json()).toMatchObject({
      user: { email, role: "owner" },
      workspace: {
        name: email.slice(0, email.lastIndexOf("@")),
        isTemporary: false,
        isEmpty: true,
      },
    });
    expect(signup.body).not.toContain(password);
    const cookie = sessionCookie(signup);
    const token = cookie.slice("shopilot_session=".length);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(signup.headers["set-cookie"]).toContain("HttpOnly");
    expect(signup.headers["set-cookie"]).toContain("SameSite=Lax");
    expect(signup.headers["set-cookie"]).toContain("Path=/");
    expect(signup.headers["set-cookie"]).toContain("Max-Age=604800");

    const stored = await pool.query<{ password_hash: string; token_hash: string }>(
      `SELECT users.password_hash, sessions.token_hash
       FROM users JOIN sessions ON sessions.user_id = users.id
       WHERE users.email = $1`,
      [email],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.password_hash).not.toBe(password);
    expect(stored.rows[0]?.token_hash).toBe(hashSessionToken(token));
    expect(stored.rows[0]?.token_hash).not.toBe(token);
    expect(initializedWorkspaceIds).toEqual([signup.json().workspace.id]);

    const me = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual(signup.json());
    expect(me.body).not.toContain(token);

    workspaceHasTables = true;
    const nonEmptyMe = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(nonEmptyMe.json().workspace.isEmpty).toBe(false);
  });

  it("validates credentials and returns EMAIL_TAKEN for an existing address", async () => {
    const email = uniqueEmail();
    const app = await appPromise;
    const invalid = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "short" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(invalid.json().details).toEqual([
      { field: "password", message: "Mật khẩu phải có từ 8 đến 128 ký tự" },
    ]);

    const invalidJson = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      headers: { "content-type": "application/json" },
      payload: '{"email":',
    });
    expect(invalidJson.statusCode).toBe(400);
    expect(invalidJson.json()).toMatchObject({ code: "VALIDATION_ERROR" });

    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });
    expect(signup.statusCode).toBe(201);

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: "EMAIL_TAKEN" });
    expect(initializedWorkspaceIds).toHaveLength(1);
  });

  it("rolls back signup rows and returns INTERNAL_ERROR when workspace initialization fails", async () => {
    const email = uniqueEmail();
    initializeWorkspaceError = true;
    const app = await appPromise;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      code: "INTERNAL_ERROR",
      message: "Dịch vụ tạm thời chưa sẵn sàng",
    });
    const rows = await pool.query(
      `SELECT
         (SELECT count(*) FROM users WHERE email = $1) AS users,
         (SELECT count(*) FROM workspaces WHERE user_id = (SELECT id FROM users WHERE email = $1)) AS workspaces,
         (SELECT count(*) FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = $1)) AS sessions`,
      [email],
    );
    expect(rows.rows[0]).toEqual({ users: "0", workspaces: "0", sessions: "0" });
    expect(response.body).not.toContain("correct horse battery staple");
  });

  it("logs in with valid credentials and rejects unknown or incorrect credentials", async () => {
    const email = uniqueEmail();
    const password = "correct horse battery staple";
    const app = await appPromise;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password },
    });
    expect(signup.statusCode).toBe(201);

    const login = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email, password },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toMatchObject(signup.json());
    expect(login.headers["set-cookie"]).toContain("HttpOnly");
    expect(login.body).not.toContain(password);

    const badPassword = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email, password: "incorrect password" },
    });
    expect(badPassword.statusCode).toBe(401);
    expect(badPassword.json()).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Email hoặc mật khẩu không đúng",
    });

    const unknownEmail = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: uniqueEmail(), password },
    });
    expect(unknownEmail.statusCode).toBe(401);
    expect(unknownEmail.json()).toEqual(badPassword.json());
  });

  it("logs out and invalidates the old session cookie", async () => {
    const email = uniqueEmail();
    const app = await appPromise;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });
    const cookie = sessionCookie(signup);
    const meBeforeLogout = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { cookie },
    });
    expect(meBeforeLogout.statusCode).toBe(200);

    const logout = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { cookie, "content-type": "application/json" },
      payload: "",
    });
    expect(logout.statusCode).toBe(204);
    expect(logout.headers["set-cookie"]).toContain("Max-Age=0");
    expect(logout.headers["set-cookie"]).toContain("Path=/");
    const remainingSessions = await pool.query<{ count: string }>(
      `SELECT count(*) FROM sessions
       JOIN users ON sessions.user_id = users.id
       WHERE users.email = $1`,
      [email],
    );
    expect(remainingSessions.rows[0]?.count).toBe("0");

    const me = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(me.statusCode).toBe(401);
    expect(me.json().code).toBe("UNAUTHORIZED");
  });

  it("rejects expired sessions and refreshes last_seen_at no more than once per minute", async () => {
    const email = uniqueEmail();
    const app = await appPromise;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });
    const cookie = sessionCookie(signup);
    const user = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
    const userId = user.rows[0]?.id;
    if (!userId) throw new Error("Signup did not persist its user");

    await pool.query(
      "UPDATE sessions SET last_seen_at = now() - interval '59 seconds' WHERE user_id = $1",
      [userId],
    );
    const before = await pool.query<{ last_seen_at: Date }>(
      "SELECT last_seen_at FROM sessions WHERE user_id = $1",
      [userId],
    );
    const recent = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    const afterRecent = await pool.query<{ last_seen_at: Date }>(
      "SELECT last_seen_at FROM sessions WHERE user_id = $1",
      [userId],
    );
    expect(recent.statusCode).toBe(200);
    expect(afterRecent.rows[0]?.last_seen_at.toISOString()).toBe(
      before.rows[0]?.last_seen_at.toISOString(),
    );

    await pool.query(
      "UPDATE sessions SET last_seen_at = now() - interval '61 seconds' WHERE user_id = $1",
      [userId],
    );
    const oldSeenAt = await pool.query<{ last_seen_at: Date }>(
      "SELECT last_seen_at FROM sessions WHERE user_id = $1",
      [userId],
    );
    const refreshed = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    const afterRefresh = await pool.query<{ last_seen_at: Date }>(
      "SELECT last_seen_at FROM sessions WHERE user_id = $1",
      [userId],
    );
    expect(refreshed.statusCode).toBe(200);
    expect(afterRefresh.rows[0]?.last_seen_at.getTime()).toBeGreaterThan(
      oldSeenAt.rows[0]?.last_seen_at.getTime() ?? 0,
    );

    await pool.query(
      "UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [userId],
    );
    const expired = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(expired.statusCode).toBe(401);
    expect(expired.json().code).toBe("UNAUTHORIZED");
  });
});
