import { createApiClient } from "@/lib/api";

import { server } from "./node";
import { MOCK_OWNER, resetMockSession } from "./session";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
});
afterAll(() => server.close());

const api = createApiClient("http://localhost");

describe("MSW auth handlers (contracts/openapi.yaml → auth)", () => {
  it("returns 401 from GET /api/v1/me when signed out", async () => {
    const { response, error } = await api.GET("/api/v1/me");
    expect(response.status).toBe(401);
    expect(error?.code).toBe("UNAUTHORIZED");
  });

  it("signs in with the test account, then /me returns the owner", async () => {
    const login = await api.POST("/api/v1/auth/login", { body: MOCK_OWNER });
    expect(login.response.status).toBe(200);
    const me = await api.GET("/api/v1/me");
    expect(me.data?.user.email).toBe(MOCK_OWNER.email);
  });

  test.each([
    ["wrong-password", { email: MOCK_OWNER.email, password: "sai-mat-khau" }],
    ["unknown-email", { email: "khong.co@shopilot.test", password: "matkhau123" }],
  ])("rejects bad credentials: %s", async (_id, body) => {
    const { response, error } = await api.POST("/api/v1/auth/login", { body });
    expect(response.status).toBe(401);
    expect(error?.message).toBe("Email hoặc mật khẩu không đúng");
  });

  it("signs up with an empty workspace and rejects a duplicate email", async () => {
    const body = { email: "moi@shopilot.test", password: "12345678" };
    const first = await api.POST("/api/v1/auth/signup", { body });
    expect(first.response.status).toBe(201);
    expect(first.data?.workspace.isEmpty).toBe(true);
    const again = await api.POST("/api/v1/auth/signup", { body });
    expect(again.response.status).toBe(409);
    expect(again.error?.code).toBe("EMAIL_TAKEN");
  });

  it("signs out", async () => {
    await api.POST("/api/v1/auth/login", { body: MOCK_OWNER });
    const logout = await api.POST("/api/v1/auth/logout");
    expect(logout.response.status).toBe(204);
    expect((await api.GET("/api/v1/me")).response.status).toBe(401);
  });
});
