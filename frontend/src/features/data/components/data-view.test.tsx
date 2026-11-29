import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";

import { resetDataMocks } from "@/mocks/data-handlers";
import { resetImportMocks } from "@/mocks/imports-handlers";
import { server } from "@/mocks/node";
import { currentSession, demoMe, resetMockSession, startSession } from "@/mocks/session";

import { DataView } from "./data-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderData() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DataView />
    </QueryClientProvider>,
  );
}

/** Radix tabs switch on mousedown. */
function openTab(name: string) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  startSession(demoMe);
});
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
  resetDataMocks();
  resetImportMocks();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("Dữ liệu (F06)", () => {
  it("lists tables with source, kind, rows, time range and roles; a click shows the first rows", async () => {
    renderData();
    const table = await screen.findByRole("table", { name: "Bảng dữ liệu" });
    const shopee = within(table).getByText("Shopee - Đơn hàng").closest("tr");
    if (!shopee) throw new Error("row not found");
    expect(within(shopee).getByText("1.842")).toBeInTheDocument();
    expect(within(shopee).getByText("01/11/2025 – 15/11/2026")).toBeInTheDocument();
    expect(within(shopee).getByText("Số tiền")).toBeInTheDocument();
    expect(within(table).getByText("Tham chiếu")).toBeInTheDocument();
    expect(screen.getByText("Dữ liệu đến 15/11/2026")).toBeInTheDocument();

    fireEvent.click(shopee);
    const dialog = await screen.findByRole("dialog", { name: "Shopee - Đơn hàng" });
    expect(within(dialog).getByText("Xem 50 dòng đầu")).toBeInTheDocument();
    expect(await within(dialog).findByText("Mã đơn hàng 1")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("row")).toHaveLength(51);
  });

  it("deletes an import batch after confirming", async () => {
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Lần nhập");
    const batches = await screen.findByRole("table", { name: "Lần nhập" });
    expect(within(batches).getByText("Thất bại")).toBeInTheDocument();
    fireEvent.click(within(batches).getByRole("button", { name: "Xóa lần nhập backup.sql" }));
    const dialog = await screen.findByRole("dialog", { name: "Xóa lần nhập?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(screen.queryByText("backup.sql")).not.toBeInTheDocument());
  });

  it("undoes a merged product group", async () => {
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Sản phẩm đã ghép");
    expect(
      await screen.findByText("3 tên biến thể (Shopee, TikTok Shop, Facebook)"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ ghép" }));
    const dialog = await screen.findByRole("dialog", { name: "Bỏ ghép nhóm sản phẩm?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Bỏ ghép" }));
    expect(await screen.findByText("Chưa có sản phẩm nào được ghép")).toBeInTheDocument();
  });

  it("deletes the workspace only after typing its name; a demo user is signed out", async () => {
    renderData();
    const button = await screen.findByRole("button", { name: "Xóa workspace" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Xóa workspace?" });
    const confirm = within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Tên workspace"), {
      target: { value: "Shop mẫu" },
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(currentSession()).toBeNull();
  });

  it("shows the empty state for a workspace without data", async () => {
    resetMockSession();
    startSession({ ...demoMe, workspace: { ...demoMe.workspace, isEmpty: true } });
    renderData();
    expect(await screen.findByRole("link", { name: "Tải dữ liệu" })).toHaveAttribute(
      "href",
      "/data/upload",
    );
  });
});
