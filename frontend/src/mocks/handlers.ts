import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

type Me = components["schemas"]["Me"];

/** Sample session: the "Dùng thử ngay" demo user (contracts/openapi.yaml → Me). */
export const demoMe: Me = {
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    email: null,
    role: "demo",
  },
  workspace: {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Shop mẫu",
    isTemporary: true,
    expiresAt: "2026-12-06T09:00:00+07:00",
    isEmpty: false,
  },
};

export const handlers = [
  http.get("*/api/v1/me", () => HttpResponse.json(demoMe)),
  http.post("*/api/v1/auth/logout", () => new HttpResponse(null, { status: 204 })),
];
