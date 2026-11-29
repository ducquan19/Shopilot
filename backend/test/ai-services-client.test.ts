import { afterEach, describe, expect, it, vi } from "vitest";

import { createAiServicesClient } from "../src/clients/ai-services.ts";

const baseUrl = "http://127.0.0.1:8000";
const internalToken = "test-internal-token-that-is-long-enough";
const workspaceId = "1c8d7461-84ee-421c-884c-fc7bdf7c7f77";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ai-services workspace client", () => {
  it("initializes workspaces and determines emptiness using authenticated internal requests", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('{"isEmpty":true}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"isEmpty":false}', { status: 200 }));
    const client = createAiServicesClient(baseUrl, internalToken);

    await client.initializeWorkspace(workspaceId);
    await expect(client.workspaceIsEmpty(workspaceId)).resolves.toBe(true);
    await expect(client.workspaceIsEmpty(workspaceId)).resolves.toBe(false);

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      new URL(`/internal/v1/workspaces/${workspaceId}`, baseUrl),
      expect.objectContaining({
        method: "PUT",
        headers: { "X-Internal-Token": internalToken },
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      new URL(`/internal/v1/workspaces/${workspaceId}/status`, baseUrl),
      expect.objectContaining({ headers: { "X-Internal-Token": internalToken } }),
    );
  });

  it("does not treat unavailable workspace status as empty", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("private upstream error", { status: 404 }),
    );
    const client = createAiServicesClient(baseUrl, internalToken);

    await expect(client.workspaceIsEmpty(workspaceId)).rejects.toThrow(
      "AI_SERVICES_WORKSPACE_STATUS_FAILED",
    );
  });

  it("reports workspace initialization failures without leaking upstream details", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("private upstream error", { status: 503 }),
    );
    const client = createAiServicesClient(baseUrl, internalToken);

    await expect(client.initializeWorkspace(workspaceId)).rejects.toThrow(
      "AI_SERVICES_WORKSPACE_INIT_FAILED",
    );
  });
});
