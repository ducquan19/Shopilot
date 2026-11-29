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
  /** Source table names, shown as chips. */
  sources: readonly string[];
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
        <div className="flex flex-wrap gap-sm">
          {sources.map((source) => (
            <Chip key={source}>{source}</Chip>
          ))}
        </div>
      </Section>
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
