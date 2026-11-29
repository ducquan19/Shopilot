import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import {
  createAccount,
  currentSession,
  demoMe,
  endSession,
  findAccount,
  startSession,
} from "./session";

type ErrorBody = components["schemas"]["Error"];
type Credentials = components["schemas"]["Credentials"];

function error(status: number, body: ErrorBody) {
  return HttpResponse.json(body, { status });
}

function readCredentials(value: unknown): Credentials | null {
  if (typeof value !== "object" || value === null) return null;
  const { email, password } = value as Record<string, unknown>;
  return typeof email === "string" && typeof password === "string" ? { email, password } : null;
}

/** Auth endpoints from contracts/openapi.yaml (auth, me). */
export const authHandlers = [
  http.get("*/api/v1/me", () => {
    const me = currentSession();
    return me
      ? HttpResponse.json(me)
      : error(401, { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn" });
  }),

  http.post("*/api/v1/auth/login", async ({ request }) => {
    const body = readCredentials(await request.json().catch(() => null));
    const account = body ? findAccount(body.email) : undefined;
    if (!body || !account || account.password !== body.password) {
      return error(401, { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng" });
    }
    return HttpResponse.json(startSession(account.me));
  }),

  http.post("*/api/v1/auth/signup", async ({ request }) => {
    const body = readCredentials(await request.json().catch(() => null));
    const details: { field: string; message: string }[] = [];
    if (!body || !/^\S+@\S+\.\S+$/.test(body.email)) {
      details.push({ field: "email", message: "Email không hợp lệ" });
    }
    if (!body || body.password.length < 8) {
      details.push({ field: "password", message: "Mật khẩu cần ít nhất 8 ký tự" });
    }
    if (!body || details.length > 0) {
      return error(400, { code: "VALIDATION_ERROR", message: "Dữ liệu không hợp lệ", details });
    }
    if (findAccount(body.email)) {
      return error(409, { code: "EMAIL_TAKEN", message: "Email này đã được đăng ký" });
    }
    return HttpResponse.json(startSession(createAccount(body.email, body.password)), {
      status: 201,
    });
  }),

  http.post("*/api/v1/auth/demo", () => HttpResponse.json(startSession(demoMe), { status: 201 })),

  http.post("*/api/v1/auth/logout", () => {
    endSession();
    return new HttpResponse(null, { status: 204 });
  }),
];
