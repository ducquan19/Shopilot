import { Pool } from "pg";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import type { components } from "@shopilot/api-types";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";
import { runMigrations } from "../src/db/migrations.ts";

type AnswerRequest = components["schemas"]["AnswerRequest"];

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

/** What the fake ai-services received, and whether it should fail. */
let requests: Array<{ workspaceId: string; request: AnswerRequest }> = [];
let answerFails = false;
let answerCount = 0;
const createdUsers: string[] = [];

const appPromise = (async () => {
  await runMigrations(pool);
  return buildApp(config, {
    aiServices: {
      checkHealth: async () => true,
      initializeWorkspace: async () => undefined,
      workspaceIsEmpty: async () => false,
      cloneSample: async () => ({ status: "cloned", conversations: [] }),
      deleteWorkspace: async () => undefined,
    },
    chat: {
      answer: async (workspaceId, request) => {
        requests.push({ workspaceId, request });
        if (answerFails) throw new Error("mock timeout");
        answerCount += 1;
        return {
          answerId: `answer-${answerCount}`,
          kind: "answer",
          text: `Doanh thu là ${answerCount}00.000đ.`,
          isEstimate: false,
          visual: null,
          anchor: { date: "2026-09-14", rule: "latest_data", dataEndsAt: null },
          trace: null,
          availableData: [],
          followups: ["Doanh thu tháng 2 là bao nhiêu?"],
        };
      },
      sourceRows: async (_workspaceId, answerId) =>
        answerId === "answer-1"
          ? { columns: [{ key: "record_id", label: "Mã đơn", format: "text" }], rows: [] }
          : null,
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

async function signUp(): Promise<{ cookie: string; workspaceId: string; workspaceName: string }> {
  const app = await appPromise;
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/signup",
    payload: {
      email: `chat-${Date.now()}-${Math.random()}@example.com`,
      password: "correct horse battery staple",
    },
  });
  const me = response.json();
  createdUsers.push(me.user.id);
  return {
    cookie: cookieOf(response),
    workspaceId: me.workspace.id,
    workspaceName: me.workspace.name,
  };
}

afterEach(async () => {
  requests = [];
  answerFails = false;
  answerCount = 0;
  if (createdUsers.length > 0) {
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUsers.splice(0)]);
  }
});

afterAll(async () => {
  await (await appPromise).close();
  await pool.end();
});

describe("conversations (F07, F11)", () => {
  it("asks, names the conversation after the first question and lists it", async () => {
    const app = await appPromise;
    const { cookie, workspaceId } = await signUp();
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/conversations",
      headers: { cookie },
    });
    expect(created.statusCode).toBe(201);
    const conversation = created.json();
    expect(conversation.title).toBeNull();
    const empty = await app.inject({
      method: "GET",
      url: "/api/v1/conversations",
      headers: { cookie },
    });
    expect(empty.json()).toEqual([]); // not listed before the first question

    const question = "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu? ".repeat(3).trim();
    const asked = await app.inject({
      method: "POST",
      url: `/api/v1/conversations/${conversation.id}/messages`,
      headers: { cookie },
      payload: { question },
    });
    expect(asked.statusCode).toBe(200);
    expect(asked.json()).toMatchObject({
      question,
      answer: { kind: "answer", answerId: "answer-1" },
    });
    expect(requests[0]).toMatchObject({ workspaceId, request: { question, history: [] } });
    expect(Date.parse(requests[0]?.request.now ?? "")).not.toBeNaN();

    const listed = (
      await app.inject({ method: "GET", url: "/api/v1/conversations", headers: { cookie } })
    ).json();
    expect(listed).toEqual([{ ...conversation, title: question.slice(0, 80) }]);
    const opened = await app.inject({
      method: "GET",
      url: `/api/v1/conversations/${conversation.id}`,
      headers: { cookie },
    });
    expect(opened.json().messages).toEqual([asked.json()]);
  });

  it("sends the last 5 answered turns, oldest first, and stores failed answers as errors", async () => {
    const app = await appPromise;
    const { cookie } = await signUp();
    const { id } = (
      await app.inject({ method: "POST", url: "/api/v1/conversations", headers: { cookie } })
    ).json();
    const ask = (question: string) =>
      app.inject({
        method: "POST",
        url: `/api/v1/conversations/${id}/messages`,
        headers: { cookie },
        payload: { question },
      });
    for (let turn = 1; turn <= 6; turn += 1) await ask(`Câu ${turn}`);
    answerFails = true;
    const failed = await ask("Câu lỗi");
    expect(failed.statusCode).toBe(200);
    expect(failed.json().answer).toMatchObject({ kind: "error", text: "Có lỗi, vui lòng thử lại" });
    answerFails = false;
    await ask("Câu cuối");
    const last = requests.at(-1)?.request.history ?? [];
    // Turns 2–6 (the error turn is not a history turn).
    expect(last.map((turn) => turn.question)).toEqual([
      "Câu 2",
      "Câu 3",
      "Câu 4",
      "Câu 5",
      "Câu 6",
    ]);
    expect(last.map((turn) => turn.answerId)).toEqual([
      "answer-2",
      "answer-3",
      "answer-4",
      "answer-5",
      "answer-6",
    ]);
  });

  it("validates the question and keeps conversations inside their workspace", async () => {
    const app = await appPromise;
    const owner = await signUp();
    const other = await signUp();
    const { id } = (
      await app.inject({
        method: "POST",
        url: "/api/v1/conversations",
        headers: { cookie: owner.cookie },
      })
    ).json();
    for (const question of ["", "x".repeat(501)]) {
      const invalid = await app.inject({
        method: "POST",
        url: `/api/v1/conversations/${id}/messages`,
        headers: { cookie: owner.cookie },
        payload: { question },
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().code).toBe("VALIDATION_ERROR");
    }
    for (const [method, url] of [
      ["GET", `/api/v1/conversations/${id}`],
      ["DELETE", `/api/v1/conversations/${id}`],
      ["POST", `/api/v1/conversations/${id}/messages`],
      ["GET", "/api/v1/conversations/not-a-uuid"],
    ] as const) {
      const response = await app.inject({
        method,
        url,
        headers: { cookie: other.cookie },
        payload: method === "POST" ? { question: "Doanh thu?" } : undefined,
      });
      expect(response.statusCode).toBe(404);
    }
    const anonymous = await app.inject({ method: "GET", url: "/api/v1/conversations" });
    expect(anonymous.statusCode).toBe(401);
  });

  it("deletes a conversation", async () => {
    const app = await appPromise;
    const { cookie } = await signUp();
    const { id } = (
      await app.inject({ method: "POST", url: "/api/v1/conversations", headers: { cookie } })
    ).json();
    const url = `/api/v1/conversations/${id}`;
    expect((await app.inject({ method: "DELETE", url, headers: { cookie } })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url, headers: { cookie } })).statusCode).toBe(404);
  });

  it("maps a message to its answer's source rows (F08)", async () => {
    const app = await appPromise;
    const owner = await signUp();
    const other = await signUp();
    const { id } = (
      await app.inject({
        method: "POST",
        url: "/api/v1/conversations",
        headers: { cookie: owner.cookie },
      })
    ).json();
    const ask = async () =>
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/conversations/${id}/messages`,
          headers: { cookie: owner.cookie },
          payload: { question: "Doanh thu tháng vừa rồi?" },
        })
      ).json();
    const first = await ask();
    answerFails = true;
    const failed = await ask();
    const rows = await app.inject({
      method: "GET",
      url: `/api/v1/messages/${first.id}/source-rows`,
      headers: { cookie: owner.cookie },
    });
    expect(rows.statusCode).toBe(200);
    expect(rows.json().columns[0].label).toBe("Mã đơn");
    for (const [cookie, messageId] of [
      [owner.cookie, failed.id],
      [other.cookie, first.id],
      [owner.cookie, "x"],
    ]) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/messages/${messageId}/source-rows`,
        headers: { cookie },
      });
      expect(response.statusCode).toBe(404);
    }
  });

  it("deleting the owner's workspace deletes its chat history", async () => {
    const app = await appPromise;
    const { cookie, workspaceName } = await signUp();
    const { id } = (
      await app.inject({ method: "POST", url: "/api/v1/conversations", headers: { cookie } })
    ).json();
    await app.inject({
      method: "POST",
      url: `/api/v1/conversations/${id}/messages`,
      headers: { cookie },
      payload: { question: "Doanh thu?" },
    });
    const removed = await app.inject({
      method: "DELETE",
      url: "/api/v1/workspace",
      headers: { cookie },
      payload: { confirmName: workspaceName },
    });
    expect(removed.statusCode).toBe(204);
    const listed = await app.inject({
      method: "GET",
      url: "/api/v1/conversations",
      headers: { cookie },
    });
    expect(listed.json()).toEqual([]);
  });
});
