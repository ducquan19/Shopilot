import { TableIcon, XIcon } from "lucide-react";
import type * as React from "react";

import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { Button } from "./button";
import { Chip } from "./chip";
import { CodeBlock } from "./code-block";

type CalculationPanelProps = {
  /** "tháng vừa rồi = 01/10/2026 – 31/10/2026", … */
  periods: readonly string[];
  /** "15/11/2026 (ngày có dữ liệu mới nhất)" */
  anchor: string;
  /** "Doanh thu — tổng tiền các đơn đã hoàn thành" */
  metrics: readonly string[];
  /** Source tables (chips) with the original columns used. */
  sources: readonly { name: string; columns: readonly string[] }[];
  /** Workspace rules applied: "Khoản 15.000đ ngoài tiền món của đơn: Phí thu hộ …". */
  rules?: readonly string[];
  sql: string;
  rowCount: number;
  onShowRawData?: () => void;
  onClose?: () => void;
  className?: string;
};

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-xs">
      <h3 className="text-label-md text-on-surface-muted">{label}</h3>
      {children}
    </section>
  );
}

/** DESIGN.md → calculation-panel ("Cách tính"), 400px on laptop and desktop. */
export function CalculationPanel({
  periods,
  anchor,
  metrics,
  sources,
  rules = [],
  sql,
  rowCount,
  onShowRawData,
  onClose,
  className,
}: CalculationPanelProps) {
  return (
    <aside
      aria-label="Cách tính"
      className={cn(
        "flex w-full shrink-0 flex-col gap-md rounded-lg border border-outline bg-surface p-lg shadow-overlay lg:w-[400px]",
        className,
      )}
    >
      <header className="flex items-center justify-between gap-sm border-b border-outline pb-sm">
        <h2 className="text-headline-md">Cách tính</h2>
        {onClose ? (
          <Button variant="ghost" size="icon" aria-label="Đóng bảng cách tính" onClick={onClose}>
            <XIcon aria-hidden="true" />
          </Button>
        ) : null}
      </header>
      <Section label="Khoảng thời gian">
        <div className="flex flex-col gap-xs text-body-md tabular-nums">
          {periods.map((period) => (
            <p key={period}>{period}</p>
          ))}
        </div>
      </Section>
      <Section label="Mốc thời gian">
        <p className="text-body-md tabular-nums">{anchor}</p>
      </Section>
      <Section label="Chỉ số">
        {metrics.map((metric) => (
          <p key={metric} className="text-body-md">
            {metric}
          </p>
        ))}
      </Section>
      <Section label="Dữ liệu đã dùng">
        <ul className="flex flex-col gap-sm">
          {sources.map((source) => (
            <li key={source.name} className="flex flex-col items-start gap-xs">
              <Chip>{source.name}</Chip>
              {source.columns.length > 0 ? (
                <p className="text-label-md text-on-surface-muted">
                  Cột: {source.columns.join(", ")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>
      {rules.length > 0 ? (
        <Section label="Quy tắc dữ liệu">
          <ul className="flex flex-col gap-xs text-body-md">
            {rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      <Section label="Câu truy vấn">
        <CodeBlock code={sql} />
      </Section>
      <footer className="flex flex-col gap-sm border-t border-outline pt-sm">
        <p className="text-body-md text-on-surface-muted tabular-nums">
          {formatNumber(rowCount)} dòng dữ liệu tham gia tính toán
        </p>
        {onShowRawData ? (
          <Button variant="secondary" className="w-full" onClick={onShowRawData}>
            <TableIcon aria-hidden="true" />
            Xem dữ liệu gốc
          </Button>
        ) : null}
      </footer>
    </aside>
  );
}
