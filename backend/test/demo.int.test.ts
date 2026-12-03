import { Pool } from "pg";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";
import { runMigrations } from "../src/db/migrations.ts";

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
  DEMO_EMAIL: "demo@shopilot.vn",
  DEMO_PASSWORD: "demo-password-for-tests",
};

function sampleAnswer(answerId: string, text: string) {
  return {
    answerId,
    kind: "answer" as const,
    text,
    isEstimate: false,
    visual: null,
    anchor: null,
    trace: null,
    availableData: [],
    followups: [],
  };
}

/** What the fake ai-services returns from clone-sample (contract `SampleConversation`). */
const sampleConversations = [
  {
    title: "Tháng 8/2026 quán mình bán được bao nhiêu tiền?",
    messages: [
      {
        question: "Tháng 8/2026 quán mình bán được bao nhiêu tiền?",
        answer: sampleAnswer("sample-a1", "Doanh thu tháng 8/2026 là 421.295.000đ."),
      },
      {
        question: "Chia theo từng kênh bán thì sao?",
        answer: sampleAnswer("sample-a2", "Cửa hàng 315.329.500đ."),
      },
    ],
  },
  {
    title: "Chi phí quảng cáo tháng 8 là bao nhiêu?",
    messages: [
      {
        question: "Chi phí quảng cáo tháng 8 là bao nhiêu?",
        answer: {
          ...sampleAnswer("sample-b1", "Không tìm thấy thông tin này trong dữ liệu"),
          kind: "not_found" as const,
        },
      },
    ],
  },
];

/** Workspaces holding data in the fake ai-services. */
let filled = new Set<string>();
let cloneFails = false;
let deleted: string[] = [];
const createdUsers: string[] = [];

const appPromise = (async () => {
  await runMigrations(pool);
  return buildApp(config, {
    aiServices: {
      checkHealth: async () => true,
      initializeWorkspace: async () => undefined,
      workspaceIsEmpty: async (workspaceId) => !filled.has(workspaceId),
      cloneSample: async (workspaceId) => {
        if (cloneFails) throw new Error("mock ai-services failure");
        if (filled.has(workspaceId)) return { status: "not_empty" as const };
        filled.add(workspaceId);
        return { status: "cloned" as const, conversations: sampleConversations };
      },
      deleteWorkspace: async (workspaceId) => {
        deleted.push(workspaceId);
        filled.delete(workspaceId);
      },
    },
  });
})();

function cookieOf(response: { headers: { "set-cookie"?: string | string[] } }): string {
  const header = response.headers["set-cookie"];
  const value = Array.isArray(header) ? header[0] : header;
  const token = value && /^shopilot_session=([^;]+)/.exec(value)?.[1];
  if (!token) throw new Error("Response did not set a session cookie");
  return `shopilot_session=${token}`;
}

afterEach(async () => {
  filled = new Set();
  cloneFails = false;
  deleted = [];
  if (createdUsers.length > 0) {
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUsers.splice(0)]);
  }
});

afterAll(async () => {
  await (await appPromise).close();
  await pool.end();
});

describe("demo workspace (F02)", () => {
  it("“Dùng thử ngay” creates a demo user with a temporary sample workspace", async () => {
    const app = await appPromise;
    const started = Date.now();
    const response = await app.inject({ method: "POST", url: "/api/v1/auth/demo" });
    expect(response.statusCode).toBe(201);
    expect(Date.now() - started).toBeLessThan(10_000);
    const me = response.json();
    createdUsers.push(me.user.id);
    expect(me.user).toMatchObject({ email: null, role: "demo" });
    expect(me.workspace).toMatchObject({ name: "Shop mẫu", isTemporary: true, isEmpty: false });
    const expiresIn = Date.parse(me.workspace.expiresAt) - Date.now();
    expect(expiresIn).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
    expect(filled.has(me.workspace.id)).toBe(true);

    const current = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { cookie: cookieOf(response) },
    });
    expect(current.json()).toEqual(me);
  });

  it("opens the demo workspace with the sample conversations, first one on top", async () => {
    const app = await appPromise;
    const demo = await app.inject({ method: "POST", url: "/api/v1/auth/demo" });
    createdUsers.push(demo.json().user.id);
    const cookie = cookieOf(demo);

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/conversations",
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().map((item: { title: string }) => item.title)).toEqual([
      "Tháng 8/2026 quán mình bán được bao nhiêu tiền?",
      "Chi phí quảng cáo tháng 8 là bao nhiêu?",
    ]);

    const first = await app.inject({
      method: "GET",
      url: `/api/v1/conversations/${list.json()[0].id}`,
      headers: { cookie },
    });
    const turns = first.json().messages;
    expect(turns.map((turn: { question: string }) => turn.question)).toEqual([
      "Tháng 8/2026 quán mình bán được bao nhiêu tiền?",
      "Chia theo từng kênh bán thì sao?",
    ]);
    expect(turns[1].answer).toEqual(sampleConversations[0]?.messages[1]?.answer);

    // The stored answerId keeps "Xem dữ liệu gốc" and follow-up history working.
    const stored = await pool.query(
      "SELECT answer_id FROM messages WHERE conversation_id = $1 ORDER BY created_at",
      [list.json()[0].id],
    );
    expect(stored.rows.map((row: { answer_id: string }) => row.answer_id)).toEqual([
      "sample-a1",
      "sample-a2",
    ]);
  });

  it("gives every click its own workspace", async () => {
    const app = await appPromise;
    const first = (await app.inject({ method: "POST", url: "/api/v1/auth/demo" })).json();
    const second = (await app.inject({ method: "POST", url: "/api/v1/auth/demo" })).json();
    createdUsers.push(first.user.id, second.user.id);
    expect(first.workspace.id).not.toBe(second.workspace.id);
  });

  it("signs the fixed demo account into a new temporary workspace each time", async () => {
    const app = await appPromise;
    const login = () =>
      app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { email: "DEMO@shopilot.vn", password: "demo-password-for-tests" },
      });
    const first = await login();
    const second = await login();
    expect(first.statusCode).toBe(200);
    createdUsers.push(first.json().user.id, second.json().user.id);
    expect(first.json().user).toMatchObject({ email: null, role: "demo" });
    expect(first.json().workspace.id).not.toBe(second.json().workspace.id);

    const wrong = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "demo@shopilot.vn", password: "not-the-demo-password" },
    });
    expect(wrong.statusCode).toBe(401);
  });

  it("rolls back the demo user when the sample cannot be copied", async () => {
    const app = await appPromise;
    cloneFails = true;
    const before = await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'demo'");
    const response = await app.inject({ method: "POST", url: "/api/v1/auth/demo" });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      code: "INTERNAL_ERROR",
      message: "Dịch vụ tạm thời chưa sẵn sàng",
    });
    const after = await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'demo'");
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("“Dùng dữ liệu mẫu” fills an empty workspace once", async () => {
    const app = await appPromise;
    const email = `owner-${Date.now()}@example.com`;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { email, password: "correct horse battery staple" },
    });
    createdUsers.push(signup.json().user.id);
    const cookie = cookieOf(signup);
    const filledResponse = await app.inject({
      method: "POST",
      url: "/api/v1/workspace/sample-data",
      headers: { cookie },
    });
    expect(filledResponse.statusCode).toBe(201);
    expect(filledResponse.json()).toMatchObject({ isEmpty: false, isTemporary: false });
    // Sample conversations are for "Dùng thử ngay" only; an owner's history stays their own.
    const history = await app.inject({
      method: "GET",
      url: "/api/v1/conversations",
      headers: { cookie },
    });
    expect(history.json()).toEqual([]);

    const again = await app.inject({
      method: "POST",
      url: "/api/v1/workspace/sample-data",
      headers: { cookie },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe("WORKSPACE_NOT_EMPTY");

    const anonymous = await app.inject({ method: "POST", url: "/api/v1/workspace/sample-data" });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe("delete workspace (F06)", () => {
  it("needs the exact workspace name, then recreates an owner's workspace empty", async () => {
    const app = await appPromise;
    const signup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: {
        email: `owner-${Date.now()}@example.com`,
        password: "correct horse battery staple",
      },
    });
    const me = signup.json();
    createdUsers.push(me.user.id);
    const cookie = cookieOf(signup);
    await app.inject({ method: "POST", url: "/api/v1/workspace/sample-data", headers: { cookie } });

    const mismatch = await app.inject({
      method: "DELETE",
      url: "/api/v1/workspace",
      headers: { cookie },
      payload: { confirmName: "sai tên" },
    });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json().code).toBe("CONFIRM_NAME_MISMATCH");
    expect(deleted).toEqual([]);

    const removed = await app.inject({
      method: "DELETE",
      url: "/api/v1/workspace",
      headers: { cookie },
      payload: { confirmName: me.workspace.name },
    });
    expect(removed.statusCode).toBe(204);
    expect(deleted).toEqual([me.workspace.id]);
    const after = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(after.json().workspace).toMatchObject({ id: me.workspace.id, isEmpty: true });
  });

  it("deletes a demo user and signs them out", async () => {
    const app = await appPromise;
    const demo = await app.inject({ method: "POST", url: "/api/v1/auth/demo" });
    const me = demo.json();
    createdUsers.push(me.user.id);
    const cookie = cookieOf(demo);
    const removed = await app.inject({
      method: "DELETE",
      url: "/api/v1/workspace",
      headers: { cookie },
      payload: { confirmName: "Shop mẫu" },
    });
    expect(removed.statusCode).toBe(204);
    expect(String(removed.headers["set-cookie"])).toContain("shopilot_session=;");
    const after = await app.inject({ method: "GET", url: "/api/v1/me", headers: { cookie } });
    expect(after.statusCode).toBe(401);
    const user = await pool.query("SELECT count(*)::int AS n FROM users WHERE id = $1", [
      me.user.id,
    ]);
    expect(user.rows[0].n).toBe(0);
  });
});
