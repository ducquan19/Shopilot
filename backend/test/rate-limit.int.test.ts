import { Pool } from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../src/app.ts";
import type { AppConfig } from "../src/config.ts";
import { runMigrations } from "../src/db/migrations.ts";
import { RateLimiter, RULES } from "../src/lib/rate-limit.ts";
import type * as Passwords from "../src/services/passwords.ts";
import { verifyPassword } from "../src/services/passwords.ts";

vi.mock("../src/services/passwords.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof Passwords>();
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) };
});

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

let now = Date.parse("2026-12-02T10:00:00+07:00");
let answers = 0;
let uploads = 0;
const createdUsers: string[] = [];
const PASSWORD = "correct horse battery staple";

const appPromise = (async () => {
  await runMigrations(pool);
  return buildApp(config, {
    rateLimiter: new RateLimiter(RULES, () => now),
    aiServices: {
      checkHealth: async () => true,
      initializeWorkspace: async () => undefined,
      workspaceIsEmpty: async () => false,
      cloneSample: async () => ({ status: "cloned", conversations: [] }),
      deleteWorkspace: async () => undefined,
    },
    chat: {
      answer: async () => {
        answers += 1;
        return {
          answerId: `answer-${answers}`,
          kind: "answer",
          text: "Doanh thu là 100.000đ.",
          isEstimate: false,
          visual: null,
          anchor: { date: "2026-09-14", rule: "latest_data", dataEndsAt: null },
          trace: null,
          availableData: [],
          followups: [],
        };
      },
      sourceRows: async () => null,
    },
    proxy: {
      forward: async () => {
        uploads += 1;
        return Response.json({ id: "b1" }, { status: 202 });
      },
    },
  });
})();

let ipCounter = 0;
function newIp(): string {
  ipCounter += 1;
  return `10.0.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`;
}

function cookieOf(response: { headers: { "set-cookie"?: string | string[] } }): string {
  const header = response.headers["set-cookie"];
  const value = Array.isArray(header) ? header[0] : header;
  const token = value && /^shopilot_session=([^;]+)/.exec(value)?.[1];
  if (!token) throw new Error("Response did not set a session cookie");
  return `shopilot_session=${token}`;
}

async function signUp(ip = newIp()): Promise<{ cookie: string; email: string }> {
  const app = await appPromise;
  const email = `limit-${Date.now()}-${Math.random()}@example.com`;
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/signup",
    remoteAddress: ip,
    payload: { email, password: PASSWORD },
  });
  expect(response.statusCode).toBe(201);
  createdUsers.push(response.json().user.id);
  return { cookie: cookieOf(response), email };
}

async function login(email: string, password: string, ip: string) {
  const app = await appPromise;
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    remoteAddress: ip,
    payload: { email, password },
  });
}

async function newConversation(cookie: string, ip: string): Promise<string> {
  const app = await appPromise;
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/conversations",
    remoteAddress: ip,
    headers: { cookie },
  });
  return response.json().id;
}

async function ask(cookie: string, conversationId: string, ip: string) {
  const app = await appPromise;
  return app.inject({
    method: "POST",
    url: `/api/v1/conversations/${conversationId}/messages`,
    remoteAddress: ip,
    headers: { cookie },
    payload: { question: "Doanh thu tháng này?" },
  });
}

function expectLimited(
  response: { statusCode: number; headers: Record<string, unknown>; json: () => unknown },
  code: string,
  message: string,
): void {
  expect(response.statusCode).toBe(429);
  expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  expect(response.json()).toEqual({ code, message });
}

afterEach(async () => {
  now += 24 * 3_600_000; // every test starts in fresh windows
  answers = 0;
  uploads = 0;
  vi.mocked(verifyPassword).mockClear();
  if (createdUsers.length > 0) {
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUsers.splice(0)]);
  }
});

afterAll(async () => {
  await (await appPromise).close();
  await pool.end();
});

describe("sign-in limits", () => {
  it("locks an email + IP after 5 failures without checking the password", async () => {
    const ip = newIp();
    const { email } = await signUp(ip);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await login(email, "wrong password!", ip)).statusCode).toBe(401);
    }
    vi.mocked(verifyPassword).mockClear();

    const locked = await login(email, PASSWORD, ip);

    expectLimited(
      locked,
      "TOO_MANY_LOGIN_ATTEMPTS",
      "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
    );
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  it("does not lock another email from the same IP", async () => {
    const ip = newIp();
    const first = await signUp(ip);
    const second = await signUp(ip);
    for (let attempt = 0; attempt < 5; attempt += 1)
      await login(first.email, "wrong password!", ip);

    expect((await login(second.email, PASSWORD, ip)).statusCode).toBe(200);
  });

  it("a success resets the failure count", async () => {
    const ip = newIp();
    const { email } = await signUp(ip);
    for (let attempt = 0; attempt < 4; attempt += 1) await login(email, "wrong password!", ip);
    expect((await login(email, PASSWORD, ip)).statusCode).toBe(200);
    for (let attempt = 0; attempt < 4; attempt += 1) await login(email, "wrong password!", ip);

    expect((await login(email, PASSWORD, ip)).statusCode).toBe(200);
  });

  it("limits sign-in attempts per IP", async () => {
    const ip = newIp();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await login(`nobody-${attempt}@example.com`, "wrong password!", ip);
    }
    expectLimited(
      await login("nobody@example.com", "wrong password!", ip),
      "RATE_LIMITED",
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
    );
  });
});

describe("sign-up and demo limits", () => {
  it("limits sign-ups per IP to 60 an hour", async () => {
    const ip = newIp();
    for (let index = 0; index < 60; index += 1) await signUp(ip);
    const app = await appPromise;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      remoteAddress: ip,
      payload: { email: `limit-extra-${Date.now()}@example.com`, password: PASSWORD },
    });
    expectLimited(
      response,
      "RATE_LIMITED",
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
    );
  });

  it("limits demos per IP to 60 an hour", async () => {
    const ip = newIp();
    const app = await appPromise;
    for (let index = 0; index < 60; index += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/demo",
        remoteAddress: ip,
      });
      expect(response.statusCode).toBe(201);
      createdUsers.push(response.json().user.id);
    }
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/demo",
      remoteAddress: ip,
    });
    expectLimited(
      response,
      "RATE_LIMITED",
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
    );
  });
});

describe("question limits", () => {
  it("allows 10 questions a minute per workspace", async () => {
    const ip = newIp();
    const { cookie } = await signUp(ip);
    const conversationId = await newConversation(cookie, ip);
    for (let index = 0; index < 10; index += 1) {
      expect((await ask(cookie, conversationId, ip)).statusCode).toBe(200);
    }

    const limited = await ask(cookie, conversationId, ip);

    expectLimited(limited, "RATE_LIMITED", "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.");
    expect(answers).toBe(10);
  });

  it("allows 100 questions a day per workspace", async () => {
    const ip = newIp();
    const { cookie } = await signUp(ip);
    const conversationId = await newConversation(cookie, ip);
    for (let index = 0; index < 100; index += 1) {
      if (index % 10 === 0) now += 60_000;
      expect((await ask(cookie, conversationId, ip)).statusCode).toBe(200);
    }
    now += 60_000;

    const limited = await ask(cookie, conversationId, ip);

    expectLimited(
      limited,
      "QUESTION_QUOTA_EXCEEDED",
      "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.",
    );
    expect(answers).toBe(100);
  });

  it("same IP: 20 demo workspaces × 10 questions are all allowed", async () => {
    const ip = newIp();
    const app = await appPromise;
    for (let person = 0; person < 20; person += 1) {
      now += 3 * 60_000; // 20 people over one hour
      const demo = await app.inject({
        method: "POST",
        url: "/api/v1/auth/demo",
        remoteAddress: ip,
      });
      expect(demo.statusCode).toBe(201);
      createdUsers.push(demo.json().user.id);
      const cookie = cookieOf(demo);
      const conversationId = await newConversation(cookie, ip);
      for (let question = 0; question < 10; question += 1) {
        expect((await ask(cookie, conversationId, ip)).statusCode).toBe(200);
      }
    }
    expect(answers).toBe(200);
  }, 30_000);
});

describe("upload limit", () => {
  it("allows 20 uploads an hour per workspace", async () => {
    const ip = newIp();
    const { cookie } = await signUp(ip);
    const app = await appPromise;
    const upload = () =>
      app.inject({
        method: "POST",
        url: "/api/v1/imports",
        remoteAddress: ip,
        headers: { cookie, "content-type": "multipart/form-data; boundary=x" },
        payload: "--x--\r\n",
      });
    for (let index = 0; index < 20; index += 1) expect((await upload()).statusCode).toBe(202);

    expectLimited(
      await upload(),
      "RATE_LIMITED",
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
    );
    expect(uploads).toBe(20);
  });
});
