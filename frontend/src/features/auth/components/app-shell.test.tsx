import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { demoMe, MOCK_OWNER, resetMockSession, startSession } from "@/mocks/session";

import { AppShell } from "./app-shell";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/overview",
}));

function renderShell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppShell>
        <h1>Tổng quan</h1>
      </AppShell>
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

describe("AppShell redirect logic (SHP-025)", () => {
  it("sends signed-out users to /login and never renders the page", async () => {
    renderShell();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByRole("heading", { name: "Tổng quan" })).not.toBeInTheDocument();
  });

  it("renders the page with the workspace menu for a signed-in owner, without the demo banner", async () => {
    startSession({
      user: { id: "u1", email: MOCK_OWNER.email, role: "owner" },
      workspace: {
        id: "w1",
        name: "chu.shop",
        isTemporary: false,
        expiresAt: null,
        isEmpty: false,
      },
    });
    renderShell();
    expect(await screen.findByRole("heading", { name: "Tổng quan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "chu.shop" })).toBeInTheDocument();
    expect(screen.queryByText("Bạn đang dùng dữ liệu mẫu")).not.toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows the demo banner for demo users", async () => {
    startSession(demoMe);
    renderShell();
    expect(await screen.findByText("Bạn đang dùng dữ liệu mẫu")).toBeInTheDocument();
  });
});
