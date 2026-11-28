import { createApiClient } from "@/lib/api";

import { demoMe } from "./handlers";
import { server } from "./node";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("MSW handlers", () => {
  it("answers GET /api/v1/me with the demo session", async () => {
    const api = createApiClient("http://localhost");
    const { data, response } = await api.GET("/api/v1/me");
    expect(response.status).toBe(200);
    expect(data).toEqual(demoMe);
  });
});
