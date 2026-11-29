import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { server } from "@/mocks/node";

import { OverviewView } from "./overview-view";

function renderOverview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OverviewView />
    </QueryClientProvider>,
  );
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("OverviewView (F09)", () => {
  it("shows last month's KPIs with changes, the data date and highlights", async () => {
    renderOverview();
    const kpis = await screen.findByRole("region", { name: "Chỉ số chính" });
    expect(within(kpis).getByText("182.450.000đ")).toBeInTheDocument();
    expect(within(kpis).getByText("+12,3% so với tháng trước")).toBeInTheDocument();
    expect(within(kpis).getByText("−2,4% so với tháng trước")).toBeInTheDocument();
    expect(within(kpis).getByText("Tháng 10/2026, chỉ tính đơn đã hoàn thành")).toBeInTheDocument();
    expect(screen.getByText("Dữ liệu đến 15/11/2026")).toBeInTheDocument();
    expect(screen.getByText("+35 triệu doanh thu dự kiến")).toBeInTheDocument();
    expect(screen.getByText("Áo khoác dù nam chống nước")).toBeInTheDocument();
  });

  it("switches the period", async () => {
    renderOverview();
    await screen.findByText("182.450.000đ");
    fireEvent.click(screen.getByRole("radio", { name: "Quý này" }));
    expect(
      await screen.findByText(
        "Quý 4/2026 (01/10–15/11, chưa trọn quý), chỉ tính đơn đã hoàn thành",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/so với quý trước/).length).toBeGreaterThan(0);
  });

  it("shows “Chưa có dữ liệu” on a KPI whose role is missing", async () => {
    server.use(
      http.get("*/api/v1/overview", () =>
        HttpResponse.json({
          period: {
            label: "tháng vừa rồi",
            start: "2026-10-01",
            end: "2026-10-31",
            partial: false,
          },
          anchor: { date: "2026-11-15", rule: "latest_data", dataEndsAt: "2026-11-15" },
          kpis: [
            {
              metric: "revenue",
              label: "Doanh thu",
              value: 182_450_000,
              previousValue: null,
              changePct: null,
            },
            {
              metric: "order_count",
              label: "Số đơn",
              value: 1186,
              previousValue: null,
              changePct: null,
            },
            {
              metric: "aov",
              label: "Giá trị đơn trung bình",
              value: 153_800,
              previousValue: null,
              changePct: null,
            },
            {
              metric: "units_sold",
              label: "Số lượng bán",
              value: null,
              previousValue: null,
              changePct: null,
              unavailableReason: "Chưa có cột số lượng",
            },
          ],
          monthlyRevenue: [],
          topProducts: [],
          channelShare: [],
          topRecommendations: [],
        }),
      ),
    );
    renderOverview();
    const kpis = await screen.findByRole("region", { name: "Chỉ số chính" });
    expect(within(kpis).getByText("Chưa có dữ liệu")).toBeInTheDocument();
    expect(within(kpis).getByText("Chưa có cột số lượng")).toBeInTheDocument();
    expect(screen.getByText("Chưa phát hiện điểm cần chú ý")).toBeInTheDocument();
  });

  it("shows the empty workspace state", async () => {
    server.use(
      http.get("*/api/v1/overview", () =>
        HttpResponse.json({
          period: {
            label: "tháng vừa rồi",
            start: "2026-10-01",
            end: "2026-10-31",
            partial: false,
          },
          anchor: { date: "2026-11-29", rule: "today", dataEndsAt: null },
          kpis: [
            {
              metric: "revenue",
              label: "Doanh thu",
              value: null,
              previousValue: null,
              changePct: null,
            },
          ],
          monthlyRevenue: [],
          topProducts: [],
          channelShare: [],
          topRecommendations: [],
        }),
      ),
    );
    renderOverview();
    expect(await screen.findByRole("link", { name: "Tải dữ liệu" })).toHaveAttribute(
      "href",
      "/data/upload",
    );
  });

  it("shows an error state with retry", async () => {
    server.use(
      http.get("*/api/v1/overview", () =>
        HttpResponse.json({ code: "INTERNAL_ERROR", message: "x" }, { status: 500 }),
      ),
    );
    renderOverview();
    expect(await screen.findByText("Có lỗi, vui lòng thử lại")).toBeInTheDocument();
  });
});
