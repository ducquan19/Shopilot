import { LogoMark } from "@/components/shell/logo";
import { Chip, StatPill } from "@/components/ui/chip";
import { ConfidenceBadge } from "@/components/ui/confidence-badge";
import { formatDate, formatMoney } from "@/lib/format";

import {
  AREA_LABELS,
  evidenceLabel,
  HORIZON_OPTIONS,
  impactLabel,
  impactNote,
} from "../recommendation-format";
import type { Horizon, Recommendation, RecommendationList } from "../recommendations.types";

export const REPORT_TITLE = "Báo cáo đề xuất chiến lược kinh doanh";

const EMPTY_TITLE = "Chưa phát hiện điểm cần chú ý";

/** "Tháng này · 3" style reference, so the summary and the detail pages point at each other. */
function itemRef(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/** One line of the summary, or the reason a horizon has none. */
function horizonStatus(list: RecommendationList): string | null {
  if (!list.available) return list.unavailableReason ?? null;
  if (list.items.length > 0) return null;
  return list.emptyReason ? `${EMPTY_TITLE}: ${list.emptyReason}` : `${EMPTY_TITLE}.`;
}

function Label({ children, className }: { children: string; className?: string }) {
  return <h4 className={className ?? "text-label-md text-on-surface-muted"}>{children}</h4>;
}

function Cover({
  workspaceName,
  dataEndsAt,
  exportedAt,
}: {
  workspaceName?: string;
  dataEndsAt: string | null;
  exportedAt: Date;
}) {
  const meta: { label: string; value: string }[] = [
    ...(workspaceName ? [{ label: "Cửa hàng", value: workspaceName }] : []),
    ...(dataEndsAt ? [{ label: "Dữ liệu đến", value: formatDate(dataEndsAt) }] : []),
    { label: "Ngày xuất", value: formatDate(exportedAt) },
  ];
  return (
    <header className="flex flex-col gap-md border-b-2 border-accent pb-md">
      <div className="flex items-center gap-sm">
        <LogoMark className="size-7" />
        <span className="text-wordmark text-title-md">Shopilot</span>
      </div>
      <h1 className="text-headline-md text-balance">{REPORT_TITLE}</h1>
      <dl className="flex flex-wrap gap-x-xl gap-y-sm">
        {meta.map((entry) => (
          <div key={entry.label} className="flex flex-col">
            <dt className="text-label-md text-on-surface-muted">{entry.label}</dt>
            <dd className="text-title-md">{entry.value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

/** Page 1: every recommendation in one table, grouped by horizon. */
function Summary({ lists }: { lists: Record<Horizon, RecommendationList> }) {
  return (
    <section aria-label="Tóm tắt" className="flex flex-col gap-sm">
      <h2 className="text-title-md">Tóm tắt</h2>
      <table className="w-full border-collapse text-left text-body-md">
        <thead>
          <tr className="border-b border-outline text-label-md text-on-surface-muted">
            <th scope="col" className="w-10 py-xs pr-sm font-medium">
              #
            </th>
            <th scope="col" className="py-xs pr-sm font-medium">
              Đề xuất
            </th>
            <th scope="col" className="py-xs pr-sm font-medium">
              Lĩnh vực
            </th>
            <th scope="col" className="py-xs text-right font-medium">
              Tác động ước tính
            </th>
          </tr>
        </thead>
        {HORIZON_OPTIONS.map((option) => {
          const list = lists[option.value];
          const status = horizonStatus(list);
          return (
            <tbody key={option.value} className="break-inside-avoid">
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={4}
                  className="bg-surface-muted px-sm py-xs text-left text-label-md"
                >
                  {option.label}
                  {status ? null : ` · ${list.items.length} đề xuất`}
                </th>
              </tr>
              {status ? (
                <tr>
                  <td colSpan={4} className="py-xs text-on-surface-muted">
                    {status}
                  </td>
                </tr>
              ) : (
                list.items.map((item, index) => (
                  <tr key={item.id} className="border-b border-outline align-top">
                    <td className="py-xs pr-sm text-on-surface-muted tabular-nums">
                      {itemRef(index)}
                    </td>
                    <td className="py-xs pr-sm text-pretty">{item.title}</td>
                    <td className="py-xs pr-sm whitespace-nowrap">{AREA_LABELS[item.area]}</td>
                    <td className="py-xs text-right whitespace-nowrap tabular-nums">
                      {item.impactVnd !== null && item.impactVnd > 0 ? (
                        <span className="text-success">+{formatMoney(item.impactVnd)}</span>
                      ) : (
                        <span className="text-on-surface-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}

function ReportItem({ item, index }: { item: Recommendation; index: number }) {
  const impact = impactLabel(item.impactVnd);
  const note = impactNote(item);
  return (
    <article className="flex break-inside-avoid flex-col gap-sm rounded-lg border border-l-4 border-outline border-l-accent px-md py-sm">
      <header className="flex items-start justify-between gap-md">
        <h3 className="flex gap-sm text-title-md text-pretty">
          <span className="text-accent tabular-nums">{itemRef(index)}</span> {item.title}
        </h3>
        <div className="flex shrink-0 items-center gap-xs">
          <Chip>{AREA_LABELS[item.area]}</Chip>
          <ConfidenceBadge level={item.confidence} />
        </div>
      </header>

      <div className="grid grid-cols-[3fr_2fr] gap-md">
        <div className="flex flex-col gap-sm">
          <section className="flex flex-col gap-xs">
            <Label>Phát hiện</Label>
            <p className="text-body-md text-pretty">{item.finding}</p>
          </section>
          {item.evidence.length > 0 ? (
            <section className="flex flex-col gap-xs">
              <Label>Bằng chứng</Label>
              <div className="flex flex-wrap gap-xs">
                {item.evidence.map((evidence) => {
                  const label = evidenceLabel(evidence);
                  return <StatPill key={label}>{label}</StatPill>;
                })}
              </div>
            </section>
          ) : null}
          {item.method ? (
            <section className="flex flex-col gap-xs">
              <Label>Cách tính</Label>
              <p className="text-body-md text-pretty text-on-surface-muted">
                {item.method.name}. {item.method.summary}
              </p>
            </section>
          ) : null}
        </div>

        <div className="flex flex-col gap-sm">
          <section className="flex flex-col gap-xs rounded-md bg-accent-container p-3">
            <Label className="text-label-md text-on-accent-container">Nên làm</Label>
            <p className="text-body-md font-semibold text-pretty text-on-accent-container">
              {item.action}
            </p>
          </section>
          {impact ? (
            <section className="flex flex-col">
              <Label>Tác động ước tính</Label>
              <p className="text-title-md text-success tabular-nums">{impact}</p>
            </section>
          ) : note ? (
            <p className="text-label-md text-on-surface-muted">{note}</p>
          ) : null}
          {item.assumptions.length > 0 ? (
            <section className="flex flex-col gap-xs">
              <Label>Giả định</Label>
              <ul className="list-disc pl-md text-label-md text-on-surface-muted">
                {item.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** One horizon's details, starting on a new page. */
function HorizonSection({ label, list }: { label: string; list: RecommendationList }) {
  const status = horizonStatus(list);
  return (
    <section className="flex break-before-page flex-col gap-sm" aria-label={label}>
      <h2 className="flex items-baseline justify-between border-b-2 border-accent pb-xs">
        <span className="text-headline-md">{label}</span>
        {status ? null : (
          <span className="text-label-md text-on-surface-muted">{list.items.length} đề xuất</span>
        )}
      </h2>
      {status ? (
        <p className="text-body-md text-on-surface-muted">{status}</p>
      ) : (
        list.items.map((item, index) => <ReportItem key={item.id} item={item} index={index} />)
      )}
    </section>
  );
}

type RecommendationsReportProps = {
  workspaceName?: string;
  lists: Record<Horizon, RecommendationList>;
  dataEndsAt: string | null;
  exportedAt: Date;
};

/**
 * Printable report of every horizon's recommendations (F14): a cover with a summary table,
 * then one page group per horizon. Shown only on paper: the page renders it while printing and
 * the browser's "Lưu dưới dạng PDF" turns it into the PDF (page numbers come from globals.css).
 */
export function RecommendationsReport({
  workspaceName,
  lists,
  dataEndsAt,
  exportedAt,
}: RecommendationsReportProps) {
  return (
    <div
      role="document"
      aria-label={REPORT_TITLE}
      className="hidden flex-col gap-lg bg-surface text-on-surface print:flex"
    >
      <Cover workspaceName={workspaceName} dataEndsAt={dataEndsAt} exportedAt={exportedAt} />
      <Summary lists={lists} />
      <p className="text-label-md text-on-surface-muted">
        Mọi con số trong báo cáo được tính từ dữ liệu bạn đã tải lên Shopilot. Tác động ước tính dựa
        trên các giả định ghi kèm từng đề xuất.
      </p>
      {HORIZON_OPTIONS.map((option) => (
        <HorizonSection key={option.value} label={option.label} list={lists[option.value]} />
      ))}
    </div>
  );
}
