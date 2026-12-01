import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { demoMe, MOCK_OWNER, resetMockSession, startSession, findAccount } from "@/mocks/session";

import { GuestOnly } from "./guest-only";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderGuarded() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GuestOnly>
        <p>Form đăng ký</p>
      </GuestOnly>
    </QueryClientProvider>,
  );
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("GuestOnly (/login, /signup)", () => {
  it("shows the form to signed-out visitors", async () => {
    renderGuarded();
    expect(await screen.findByText("Form đăng ký")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  // "Đăng ký để lưu dữ liệu của bạn" on the demo banner must open the form (F02), not bounce back.
  it("lets a demo user open the form", async () => {
    startSession(demoMe);
    renderGuarded();
    await waitFor(() => expect(screen.getByText("Form đăng ký")).toBeInTheDocument());
    // Give the session query time to resolve; the demo user must stay on the form.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText("Form đăng ký")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sends a signed-in owner to Tổng quan", async () => {
    const owner = findAccount(MOCK_OWNER.email);
    if (!owner) throw new Error("missing mock owner");
    startSession(owner.me);
    renderGuarded();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/overview"));
    expect(screen.queryByText("Form đăng ký")).not.toBeInTheDocument();
  });
});
