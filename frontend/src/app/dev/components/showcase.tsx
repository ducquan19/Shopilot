"use client";

import { DatabaseIcon, SearchXIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { BarChartCard } from "@/components/charts/bar-chart-card";
import { BarList, BarListCard } from "@/components/charts/bar-list-card";
import { DonutChartCard } from "@/components/charts/donut-chart-card";
import { KpiCard } from "@/components/charts/kpi-card";
import { LineChartCard } from "@/components/charts/line-chart-card";
import { DemoBanner } from "@/components/shell/demo-banner";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { TopNav } from "@/components/shell/top-nav";
import { AnswerCard, AnswerLoading } from "@/components/ui/answer-card";
import { Button } from "@/components/ui/button";
import { CalculationPanel } from "@/components/ui/calculation-panel";
import { Card, CardCaption, CardHeader, CardTitle } from "@/components/ui/card";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";
import { Chip, ChipButton } from "@/components/ui/chip";
import { CodeBlock } from "@/components/ui/code-block";
import { ConfidenceBadge } from "@/components/ui/confidence-badge";
import { ConfidenceBar } from "@/components/ui/confidence-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { DropZone } from "@/components/ui/drop-zone";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { HighlightCard } from "@/components/ui/highlight-card";
import { Input } from "@/components/ui/input";
import {
  RecommendationCard,
  type RecommendationFeedback,
} from "@/components/ui/recommendation-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  SkeletonChartCard,
  SkeletonKpiCard,
  SkeletonTable,
  SkeletonText,
} from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatMoney, formatNumber } from "@/lib/format";

// Sample data from DESIGN.md → Screens ("Shop mẫu", data up to 14/09/2026).

const MONTHLY_REVENUE = [271, 296, 265, 306, 295, 199, 309, 328, 334, 325, 360, 421].map(
  (million, index) => {
    const month = ((8 + index) % 12) + 1;
    const year = index < 4 ? 2025 : 2026;
    return { label: `${String(month).padStart(2, "0")}/${year}`, value: million * 1_000_000 };
  },
);

const CHANNELS = [
  { label: "Cửa hàng", value: 315_329_500 },
  { label: "GrabFood", value: 62_019_500 },
  { label: "ShopeeFood", value: 43_946_000 },
];

const TOP_PRODUCTS = [
  { label: "Trà sữa trân châu (L)", value: 58_914_000 },
  { label: "Cà phê sữa (M)", value: 15_745_000 },
  { label: "Trà đào cam sả (M)", value: 15_668_000 },
  { label: "Trà sữa trân châu (M)", value: 14_726_000 },
  { label: "Bạc xỉu (M)", value: 12_150_500 },
];

const COMPARISON = [
  { label: "02/2026", value: 199_205_500 },
  { label: "08/2026", value: 421_295_000 },
];

type ProductRow = { name: string; revenue: number; quantity: number };

const QUARTER_PRODUCTS: ProductRow[] = [
  { name: "Trà sữa trân châu (L)", revenue: 91_185_000, quantity: 1732 },
  { name: "Cà phê sữa (M)", revenue: 39_919_000, quantity: 1377 },
  { name: "Trà sữa trân châu (M)", revenue: 37_889_000, quantity: 862 },
  { name: "Trà đào cam sả (M)", revenue: 37_521_000, quantity: 963 },
  { name: "Bạc xỉu (M)", revenue: 30_454_000, quantity: 910 },
];

const PRODUCT_COLUMNS: DataTableColumn<ProductRow>[] = [
  { key: "name", header: "Sản phẩm", cell: (row) => row.name },
  { key: "revenue", header: "Doanh thu", align: "right", cell: (row) => formatMoney(row.revenue) },
  {
    key: "quantity",
    header: "Số lượng",
    align: "right",
    cell: (row) => formatNumber(row.quantity),
  },
];

const SQL = `SELECT coalesce(sum(order_amount) FILTER (WHERE status = 'completed'), 0) AS value
FROM v_orders
WHERE event_date BETWEEN DATE '2026-08-01' AND DATE '2026-08-31';
SELECT coalesce(sum(order_amount) FILTER (WHERE status = 'completed'), 0) AS value
FROM v_orders
WHERE event_date BETWEEN DATE '2026-02-01' AND DATE '2026-02-28'`;

const PERIODS = [
  { value: "last_month", label: "Tháng vừa rồi" },
  { value: "this_quarter", label: "Quý này" },
  { value: "this_year", label: "Năm nay" },
  { value: "all", label: "Toàn bộ" },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-md border-t border-outline pt-lg">
      <h2 className="text-headline-md">{title}</h2>
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="text-label-md text-on-surface-muted">{children}</p>;
}

export function Showcase() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["value"]>("last_month");
  const [calcOpen, setCalcOpen] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [feedback, setFeedback] = useState<RecommendationFeedback | null>(null);
  const [files, setFiles] = useState<string[]>([]);

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav workspaceName="Shop mẫu" />
      <DemoBanner />
      <PageContainer className="gap-xl">
        <PageHeader
          title="Thư viện component"
          caption="Dữ liệu đến 14/09/2026"
          actions={
            <SegmentedControl
              label="Khoảng thời gian"
              options={PERIODS}
              value={period}
              onValueChange={setPeriod}
            />
          }
        />

        <Section title="Nút">
          <div className="flex flex-wrap items-center gap-sm">
            <Button>Tải dữ liệu</Button>
            <Button variant="secondary">Tải thêm file</Button>
            <Button variant="danger">Xóa vĩnh viễn</Button>
            <Button variant="ghost">Hữu ích</Button>
            <Button variant="link">Xem tất cả đề xuất</Button>
            <Button disabled>Bắt đầu nhập</Button>
          </div>
          <div className="max-w-[400px]">
            <Input placeholder="Hỏi gì đó về cửa hàng của bạn…" aria-label="Ô nhập mẫu" />
          </div>
        </Section>

        <Section title="Chỉ số (KPI)">
          <div className="grid grid-cols-4 gap-md">
            <KpiCard label="Doanh thu" value={421_295_000} format="money" change={17.0} />
            <KpiCard label="Số đơn" value={5523} change={12.8} />
            <KpiCard label="Giá trị đơn trung bình" value={76_280} format="money" change={3.7} />
            <KpiCard label="Số lượng bán" value={10_470} change={12.3} />
            <KpiCard label="Doanh thu" value={null} format="money" />
            <KpiCard label="Số đơn" value={0} change={0} />
            <KpiCard label="Doanh thu" value={null} status="loading" />
            <KpiCard label="Số lượng bán" value={null} status="error" onRetry={() => undefined} />
          </div>
          <Label>Tháng 08/2026, chỉ tính đơn đã hoàn thành</Label>
        </Section>

        <Section title="Biểu đồ">
          <div className="grid grid-cols-12 gap-md">
            <LineChartCard
              className="col-span-8"
              title="Doanh thu theo tháng"
              caption="09/2025 – 08/2026"
              data={MONTHLY_REVENUE}
              labelPrefix="Tháng"
            />
            <DonutChartCard
              className="col-span-4"
              title="Doanh thu theo kênh"
              caption="Tháng 08/2026"
              data={CHANNELS}
            />
            <BarListCard
              className="col-span-8"
              title="Top 10 sản phẩm"
              caption="Tháng 08/2026"
              data={TOP_PRODUCTS}
            />
            <HighlightCard
              className="col-span-4"
              items={[
                {
                  title: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9",
                  detail: "+44,4 triệu doanh thu dự kiến",
                },
                {
                  title: "Tỷ trọng Cửa hàng đang giảm",
                  detail:
                    "Tỷ trọng doanh thu của Cửa hàng giảm từ 90,6% (07/2026) xuống 74,8% (08/2026).",
                },
                {
                  title: "Dồn khuyến mãi vào ngày bán chậm",
                  detail:
                    "Thứ Ba có doanh thu cao gấp 1,54 lần ngày bán chậm nhất trong tuần (06–08/2026).",
                },
              ]}
            />
            <BarChartCard
              className="col-span-6"
              title="So sánh doanh thu"
              data={COMPARISON}
              highlightIndex={1}
              labelPrefix="Tháng"
            />
            <LineChartCard
              className="col-span-6"
              title="Doanh thu theo tháng"
              data={[]}
              status="loading"
            />
            <DonutChartCard
              className="col-span-4"
              title="Doanh thu theo kênh"
              data={[]}
              status="empty"
              emptyDescription="Tải file bán hàng để xem biểu đồ này."
            />
            <BarListCard
              className="col-span-4"
              title="Top 10 sản phẩm"
              data={[]}
              status="error"
              onRetry={() => undefined}
            />
            <BarChartCard
              className="col-span-4"
              title="Doanh thu theo ngày"
              data={[]}
              status="empty"
            />
          </div>
        </Section>

        <Section title="Hỏi đáp">
          <div className="flex items-start justify-center gap-lg">
            <div className="flex w-full max-w-[760px] flex-1 flex-col gap-md">
              <ChatUserBubble>Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?</ChatUserBubble>
              <AnswerCard
                meta="Dữ liệu đến 14/09/2026"
                onShowCalculation={() => setCalcOpen((open) => !open)}
                calculationOpen={calcOpen}
                followUps={[
                  "Sản phẩm nào đóng góp nhiều nhất vào phần tăng?",
                  "So với cùng kỳ năm ngoái?",
                  "Doanh thu theo kênh tháng 8?",
                ]}
                visual={
                  <div className="rounded-md border border-outline bg-background p-md">
                    <BarList data={COMPARISON} highlightIndex={1} />
                  </div>
                }
              >
                Doanh thu tháng 08/2026 là <strong>421.295.000đ</strong>, cao hơn tháng 2/2026 là{" "}
                <strong>222.089.500đ</strong> (<strong>+111,5%</strong>).
              </AnswerCard>
              <ChatUserBubble>Top 5 sản phẩm bán chạy quý này?</ChatUserBubble>
              <AnswerCard
                meta="Dữ liệu đến 14/09/2026"
                onShowCalculation={() => setCalcOpen(true)}
                visual={
                  <DataTable
                    columns={PRODUCT_COLUMNS}
                    rows={QUARTER_PRODUCTS}
                    rowKey={(row) => row.name}
                    caption="Top 5 sản phẩm"
                  />
                }
              >
                Quý 3/2026 (01/07–14/09, chưa trọn quý), <strong>5</strong> sản phẩm có doanh thu
                cao nhất:
              </AnswerCard>
              <AnswerLoading />
              <AnswerCard
                visual={
                  <div className="flex flex-col gap-xs">
                    <Label>Dữ liệu hiện có:</Label>
                    <div className="flex flex-wrap gap-sm">
                      <Chip>Đơn hàng từ 01/02/2025 đến 14/09/2026</Chip>
                      <Chip>Kênh bán: Cửa hàng, GrabFood, ShopeeFood</Chip>
                      <Chip>51 sản phẩm</Chip>
                    </div>
                  </div>
                }
              >
                Không tìm thấy thông tin này trong dữ liệu.
              </AnswerCard>
            </div>
            {calcOpen ? (
              <CalculationPanel
                periods={[
                  "tháng vừa rồi = 01/08/2026 – 31/08/2026",
                  "tháng 2 = 01/02/2026 – 28/02/2026",
                ]}
                anchor="14/09/2026 (ngày có dữ liệu mới nhất)"
                metrics={["Doanh thu — tổng tiền các đơn đã hoàn thành"]}
                sources={[
                  {
                    name: "Cửa hàng - DanhSachHoaDon",
                    columns: ["Thời gian", "Trạng thái", "Tổng sau giảm giá"],
                  },
                  {
                    name: "Giao hàng online - don-hang-online",
                    columns: ["Ngày giờ", "Trạng thái", "Thành tiền"],
                  },
                ]}
                rules={[
                  "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon): Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
                ]}
                sql={SQL}
                rowCount={8566}
                onShowRawData={() => undefined}
                onClose={() => setCalcOpen(false)}
              />
            ) : null}
          </div>
        </Section>

        <Section title="Đề xuất">
          <Tabs defaultValue="month">
            <TabsList aria-label="Khoảng đề xuất">
              <TabsTrigger value="today">Hôm nay</TabsTrigger>
              <TabsTrigger value="month">Tháng này</TabsTrigger>
              <TabsTrigger value="year">Năm nay</TabsTrigger>
            </TabsList>
            <TabsContent value="today">
              <Card>
                <EmptyState title="Chưa phát hiện điểm cần chú ý" />
              </Card>
            </TabsContent>
            <TabsContent value="month">
              <div className="grid grid-cols-2 gap-md">
                <RecommendationCard
                  area="Nhập hàng"
                  confidence="high"
                  title="Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9"
                  finding="Tháng 8/2026, Trà sữa trân châu (L) bán gấp 4,1 lần tháng 7 và chiếm 14,0% doanh thu."
                  evidence={["07/2026: 14.472.000đ", "08/2026: 58.914.000đ"]}
                  onAskChatbot={() => undefined}
                  action="Tăng lượng Trà sữa trân châu (L) chuẩn bị mỗi ngày trong tháng 9/2026."
                  impact="+44.442.000đ doanh thu"
                  assumptions={["Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."]}
                  feedback={feedback}
                  onFeedback={setFeedback}
                />
                <RecommendationCard
                  area="Sản phẩm"
                  confidence="medium"
                  title="Bánh mì que pate không bán được 45 ngày"
                  finding="Bánh mì que pate không có đơn nào từ 01/08/2026 đến 14/09/2026."
                  evidence={["Số ngày không bán: 45"]}
                  onAskChatbot={() => undefined}
                  action="Kiểm tra món này còn trên menu không; nếu còn, thử bán kèm combo hoặc tạm ngưng nhập nguyên liệu."
                  onFeedback={() => undefined}
                />
              </div>
            </TabsContent>
            <TabsContent value="year">
              <Card>
                <EmptyState title="Cần ít nhất 12 tháng dữ liệu" />
              </Card>
            </TabsContent>
          </Tabs>
          <div className="flex flex-wrap gap-sm">
            <ConfidenceBadge level="high" />
            <ConfidenceBadge level="medium" />
            <ConfidenceBadge level="low" />
            <Chip>Khuyến mãi</Chip>
            <ChipButton>Doanh thu tháng 2 là bao nhiêu?</ChipButton>
          </div>
        </Section>

        <Section title="Tải và quản lý dữ liệu">
          <DropZone onFiles={(picked) => setFiles(picked.map((file) => file.name))} />
          {files.length > 0 ? <Label>Đã chọn: {files.join(", ")}</Label> : null}
          <Card>
            <CardHeader>
              <CardTitle>File đã chọn</CardTitle>
              <CardCaption>4 file</CardCaption>
            </CardHeader>
            <div className="flex flex-wrap items-center gap-lg">
              <StatusChip status="success" label="Đã đọc" />
              <StatusChip status="success" label="Hoàn tất" />
              <StatusChip status="processing" label="Đang xử lý…" progress={60} />
              <StatusChip status="pending" label="Chờ" />
              <StatusChip status="pending" label="Chờ xác nhận" />
              <StatusChip status="failed" label="Bị từ chối" />
              <StatusChip status="failed" label="Thất bại" />
            </div>
            <div className="flex flex-col gap-sm">
              <ConfidenceBar value={98} />
              <ConfidenceBar value={62} />
              <ConfidenceBar value={58} />
            </div>
          </Card>
          <div className="grid grid-cols-3 gap-md">
            <Card>
              <EmptyState
                icon={DatabaseIcon}
                title="Chưa có dữ liệu"
                description="Tải file Excel, CSV hoặc SQL để bắt đầu."
                action={<Button>Tải dữ liệu</Button>}
              />
            </Card>
            <Card>
              <EmptyState icon={SearchXIcon} title="Không tìm thấy thông tin này trong dữ liệu." />
            </Card>
            <Card>
              <ErrorState onRetry={() => undefined} />
            </Card>
          </div>
          <DataTable
            columns={PRODUCT_COLUMNS}
            rows={[]}
            rowKey={(row) => row.name}
            empty={<EmptyState title="Chưa có dữ liệu" />}
          />
        </Section>

        <Section title="Trạng thái đang tải">
          <div className="grid grid-cols-3 gap-md">
            <SkeletonKpiCard />
            <SkeletonChartCard className="col-span-2" />
            <SkeletonTable className="col-span-2" />
            <SkeletonText />
          </div>
        </Section>

        <Section title="Hộp thoại và mã">
          <Card className="border-danger">
            <CardHeader>
              <CardTitle>Vùng nguy hiểm</CardTitle>
            </CardHeader>
            <p className="text-body-md text-on-surface-muted">
              Xóa toàn bộ dữ liệu, file gốc và lịch sử hỏi đáp của workspace này. Không thể hoàn
              tác.
            </p>
            <div>
              <Button variant="danger" onClick={() => setDialogOpen(true)}>
                Xóa workspace
              </Button>
            </div>
          </Card>
          <ConfirmDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            title="Xóa workspace?"
            description='Nhập tên workspace "Shop mẫu" để xác nhận.'
            confirmText="Shop mẫu"
            confirmTextLabel="Tên workspace"
            confirmLabel="Xóa vĩnh viễn"
            destructive
            onConfirm={() => setDialogOpen(false)}
          />
          <CodeBlock code={SQL} />
        </Section>
      </PageContainer>
    </div>
  );
}
