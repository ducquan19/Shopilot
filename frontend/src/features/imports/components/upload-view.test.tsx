import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { DEMO_BATCH_ID, resetImportMocks } from "@/mocks/imports-handlers";
import { server } from "@/mocks/node";

import type { ImportBatch } from "../imports.types";
import { UploadView } from "./upload-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderUpload() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <UploadView />
    </QueryClientProvider>,
  );
  return view.container;
}

function pick(container: HTMLElement, files: File[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input not found");
  fireEvent.change(input, { target: { files } });
}

const acceptedBatch: ImportBatch = {
  id: DEMO_BATCH_ID,
  status: "processing",
  createdAt: "2026-11-15T09:12:00+07:00",
  fileNames: ["don-hang-shopee-T10.xlsx", "tiktok-orders.csv"],
  files: [],
  tables: [],
  questions: [],
  report: null,
  error: null,
};

const file = (name: string, content = "Mã đơn hàng,Ngày đặt hàng\nSP1,15/10/2026") =>
  new File([content], name, { lastModified: 1 });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetImportMocks();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("UploadView (F03)", () => {
  it("lists picked files with default source names and per-file errors", () => {
    const container = renderUpload();
    expect(screen.getByText("Kéo thả file vào đây hoặc chọn file")).toBeInTheDocument();
    expect(screen.queryByText("File đã chọn", { selector: "h2" })).not.toBeInTheDocument();

    pick(container, [file("don-hang-shopee-T10.xlsx"), file("bao-cao.pdf")]);

    expect(screen.getByText("2 file")).toBeInTheDocument();
    expect(screen.getByLabelText("Tên nguồn của don-hang-shopee-T10.xlsx")).toHaveValue(
      "don-hang-shopee-T10",
    );
    const rows = screen.getAllByRole("row");
    expect(within(rows[1] as HTMLElement).getByText("Chờ")).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText("Bị từ chối")).toBeInTheDocument();
    expect(screen.getByText("Chỉ hỗ trợ file .xlsx, .xls, .csv, .sql")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bắt đầu nhập" })).toBeEnabled();
  });

  it("disables “Bắt đầu nhập” when no file can be sent, and “Hủy” clears the list", () => {
    const container = renderUpload();
    pick(container, [file("bao-cao.pdf")]);
    expect(screen.getByRole("button", { name: "Bắt đầu nhập" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByText("bao-cao.pdf")).not.toBeInTheDocument();
  });

  it("uploads the valid files with their source names and opens the batch", async () => {
    // jsdom's multipart bodies cannot be read back in Node, so capture what is appended instead.
    const append = vi.spyOn(FormData.prototype, "append");
    server.use(
      http.post("*/api/v1/imports", () => HttpResponse.json(acceptedBatch, { status: 202 })),
    );
    const container = renderUpload();
    pick(container, [file("don-hang-shopee-T10.xlsx"), file("tiktok-orders.csv"), file("x.pdf")]);
    fireEvent.change(screen.getByLabelText("Tên nguồn của don-hang-shopee-T10.xlsx"), {
      target: { value: "Shopee" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu nhập" }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/data/imports/${DEMO_BATCH_ID}`));
    const parts = append.mock.calls.map(([name, value]) => [
      name,
      value instanceof File ? value.name : value,
    ]);
    expect(parts).toEqual([
      ["files", "don-hang-shopee-T10.xlsx"],
      ["sourceNames", "Shopee"],
      ["files", "tiktok-orders.csv"],
      ["sourceNames", "tiktok-orders"],
    ]);
    append.mockRestore();
  });

  it("shows the server's reason when every file is rejected", async () => {
    server.use(
      http.post("*/api/v1/imports", () =>
        HttpResponse.json(
          {
            ...acceptedBatch,
            status: "failed",
            fileNames: ["backup.sql"],
            files: [
              {
                fileName: "backup.sql",
                sourceName: "backup",
                sizeBytes: 18,
                status: "rejected",
                error: "File SQL chỉ được chứa CREATE TABLE và INSERT",
              },
            ],
            error: "Không có file nào đọc được",
          },
          { status: 202 },
        ),
      ),
    );
    const container = renderUpload();
    pick(container, [file("backup.sql", "DROP TABLE orders;")]);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu nhập" }));
    expect(
      await screen.findByText("File SQL chỉ được chứa CREATE TABLE và INSERT"),
    ).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Bắt đầu nhập" })).toBeDisabled();
  });

  it("shows the contract message for the workspace row limit, never a technical error", async () => {
    server.use(
      http.post("*/api/v1/imports", () =>
        HttpResponse.json(
          { code: "WORKSPACE_ROW_LIMIT", message: "Workspace sẽ vượt quá 500.000 dòng" },
          { status: 413 },
        ),
      ),
    );
    const container = renderUpload();
    pick(container, [file("tiktok-orders.csv")]);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu nhập" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workspace sẽ vượt quá 500.000 dòng",
    );
  });

  it("shows the rate-limit message when uploading too often", async () => {
    server.use(
      http.post("*/api/v1/imports", () =>
        HttpResponse.json(
          {
            code: "RATE_LIMITED",
            message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
          },
          { status: 429 },
        ),
      ),
    );
    const container = renderUpload();
    pick(container, [file("tiktok-orders.csv")]);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu nhập" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
    );
  });

  it("shows “Có lỗi, vui lòng thử lại” on an unexpected error", async () => {
    server.use(http.post("*/api/v1/imports", () => HttpResponse.text("boom", { status: 500 })));
    const container = renderUpload();
    pick(container, [file("tiktok-orders.csv")]);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu nhập" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Có lỗi, vui lòng thử lại");
    expect(alert).not.toHaveTextContent("boom");
  });
});
