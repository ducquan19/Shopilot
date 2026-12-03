import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { resetDataMocks } from "@/mocks/data-handlers";
import { resetImportMocks } from "@/mocks/imports-handlers";
import { server } from "@/mocks/node";
import { resetRulesMocks } from "@/mocks/rules-handlers";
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
  resetRulesMocks();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("Dữ liệu (F06)", () => {
  it("lists tables with source, kind, rows, time range and roles; a click shows the first rows", async () => {
    renderData();
    const table = await screen.findByRole("table", { name: "Bảng dữ liệu" });
    const orders = within(table).getByText("Cửa hàng - DanhSachHoaDon").closest("tr");
    if (!orders) throw new Error("row not found");
    expect(within(orders).getByText("78.847")).toBeInTheDocument();
    expect(within(orders).getByText("01/02/2025 – 14/09/2026")).toBeInTheDocument();
    expect(within(orders).getByText("Số tiền")).toBeInTheDocument();
    expect(within(table).getAllByText("Tham chiếu")).toHaveLength(2);
    expect(screen.getByText("Dữ liệu đến 14/09/2026")).toBeInTheDocument();

    fireEvent.click(orders);
    const dialog = await screen.findByRole("dialog", { name: "Cửa hàng - DanhSachHoaDon" });
    expect(within(dialog).getByText("Xem 50 dòng đầu")).toBeInTheDocument();
    expect(await within(dialog).findByText("Mã hóa đơn 1")).toBeInTheDocument();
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
    // Rows this batch overwrote come back (ADR-0012).
    expect(dialog).toHaveTextContent(
      "các dòng của lần nhập trước mà lần này đã ghi đè sẽ được khôi phục",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(screen.queryByText("backup.sql")).not.toBeInTheDocument());
  });

  it("refreshes a batch that is still processing until it finishes, then the tables", async () => {
    const batch = {
      id: "b-live",
      createdAt: "2026-12-03T08:00:00+07:00",
      fileNames: ["don-hang-moi.csv"],
    };
    let status = "processing";
    let tableLoads = 0;
    server.use(
      http.get("*/api/v1/imports", () => HttpResponse.json([{ ...batch, status }])),
      http.get("*/api/v1/tables", () => {
        tableLoads += 1;
        return HttpResponse.json([]);
      }),
    );
    renderData();
    await waitFor(() => expect(tableLoads).toBe(1));
    openTab("Lần nhập");
    const batches = await screen.findByRole("table", { name: "Lần nhập" });
    expect(within(batches).getByText("Đang xử lý…")).toBeInTheDocument();

    status = "completed";
    expect(
      await within(batches).findByText("Hoàn tất", undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    // The finished batch changed the data: tables (and other data views) load again.
    await waitFor(() => expect(tableLoads).toBe(2));
  });

  it("undoes a merged product group", async () => {
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Sản phẩm đã ghép");
    expect(
      await screen.findByText("2 tên biến thể (Cửa hàng, Giao hàng online)"),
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

describe("Quy tắc dữ liệu (F06, domains §4.1)", () => {
  async function openRules() {
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Quy tắc dữ liệu");
    return screen.findByRole("table", { name: "Quy tắc dữ liệu" });
  }

  function ruleRow(table: HTMLElement, subject: string) {
    const row = within(table).getByText(subject).closest("tr");
    if (!row) throw new Error("rule row not found");
    return row;
  }

  it("lists every rule with its option, when it applies, and where it came from", async () => {
    const table = await openRules();
    const gap = ruleRow(table, "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)");
    expect(
      within(gap).getByLabelText(
        "Lựa chọn cho Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
      ),
    ).toHaveValue("exclude");
    expect(within(gap).getByText("Áp dụng ngay")).toBeInTheDocument();
    expect(within(gap).getByText("02/11/2026 08:05")).toBeInTheDocument();
    const duplicates = ruleRow(table, "Dòng giống hệt nhau trong DanhSachHoaDonChiTiet");
    expect(within(duplicates).getByText("Áp dụng cho lần nhập sau")).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(7);
  });

  it("changes a rule's option with PATCH", async () => {
    let sent: unknown = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "PATCH") sent = await request.clone().json();
    });
    const table = await openRules();
    const select = within(table).getByLabelText("Lựa chọn cho Bảng SoQuy");
    expect(select).toHaveValue("not_sales");
    fireEvent.change(select, { target: { value: "sales" } });
    await waitFor(() => expect(sent).toEqual({ option: "sales" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Lựa chọn cho Bảng SoQuy")).toHaveValue("sales"),
    );
  });

  it("shows the error message when a change is refused", async () => {
    server.use(
      http.patch("*/api/v1/rules/:ruleId", () =>
        HttpResponse.json(
          { code: "INVALID_ANSWER", message: "Lựa chọn không hợp lệ" },
          { status: 400 },
        ),
      ),
    );
    const table = await openRules();
    fireEvent.change(within(table).getByLabelText("Lựa chọn cho Bảng SoQuy"), {
      target: { value: "sales" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Lựa chọn không hợp lệ");
  });

  it("deletes a rule after confirming", async () => {
    const table = await openRules();
    fireEvent.click(within(table).getByRole("button", { name: "Xóa quy tắc Bảng BaoCaoTonKho" }));
    const dialog = await screen.findByRole("dialog", { name: "Xóa quy tắc?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(screen.queryByText("Bảng BaoCaoTonKho")).not.toBeInTheDocument());
  });

  it("shows the empty state", async () => {
    server.use(http.get("*/api/v1/rules", () => HttpResponse.json([])));
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Quy tắc dữ liệu");
    expect(await screen.findByText("Chưa có quy tắc nào")).toBeInTheDocument();
  });

  it("shows the error state with a retry", async () => {
    server.use(
      http.get("*/api/v1/rules", () =>
        HttpResponse.json({ code: "INTERNAL_ERROR", message: "x" }, { status: 500 }),
      ),
    );
    renderData();
    await screen.findByRole("table", { name: "Bảng dữ liệu" });
    openTab("Quy tắc dữ liệu");
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeInTheDocument();
  });
});
