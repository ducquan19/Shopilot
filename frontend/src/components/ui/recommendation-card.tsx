"use client";

import {
  ChevronDownIcon,
  FlaskConicalIcon,
  MessageSquareIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "lucide-react";
import { useId, useState } from "react";

import { cn } from "@/lib/utils";

import { Button } from "./button";
import { Chip, StatPill } from "./chip";
import { ConfidenceBadge, type ConfidenceLevel } from "./confidence-badge";

export type RecommendationFeedback = "useful" | "not_relevant";

/** How a model-based finding was computed (ADR-0009). */
export type RecommendationMethod = {
  /** Plain words: "Dự báo dựa trên lịch sử bán hàng". */
  name: string;
  /** Why it can be trusted, in plain words: "Đã thử dự báo lại 4 lần…". */
  summary: string;
  /** Model, test and scores, behind "Chi tiết kỹ thuật". */
  details?: string | null;
};

type RecommendationCardProps = {
  /** "Nhập hàng", "Sản phẩm", "Khuyến mãi", "Kênh" */
  area: string;
  title: string;
  confidence: ConfidenceLevel;
  finding: string;
  /** Stat pills, e.g. "12/2025: 58.300.000đ". */
  evidence: readonly string[];
  /** "Hỏi chatbot" link next to the evidence. */
  onAskChatbot?: () => void;
  action: string;
  /** "+35.000.000đ doanh thu"; omitted for early signals. */
  impact?: string;
  /** Shown instead of the impact, e.g. "Tín hiệu sớm, chưa đủ để kết luận". */
  note?: string;
  assumptions?: readonly string[];
  /** How the finding was computed, shown as "Cách tính". */
  method?: RecommendationMethod | null;
  feedback?: RecommendationFeedback | null;
  onFeedback?: (feedback: RecommendationFeedback) => void;
  className?: string;
};

/** DESIGN.md → recommendation-card: 4px amber bar on the left edge. */
export function RecommendationCard({
  area,
  title,
  confidence,
  finding,
  evidence,
  onAskChatbot,
  action,
  impact,
  note,
  assumptions = [],
  method = null,
  feedback = null,
  onFeedback,
  className,
}: RecommendationCardProps) {
  const [showAssumptions, setShowAssumptions] = useState(false);
  const assumptionsId = useId();
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();

  return (
    <article
      className={cn(
        "flex h-full flex-col justify-between gap-md rounded-lg border border-l-4 border-outline border-l-accent bg-surface px-lg py-5 shadow-card",
        className,
      )}
    >
      <div className="flex flex-col gap-md">
        <header className="flex flex-col gap-sm">
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <Chip>{area}</Chip>
            <ConfidenceBadge level={confidence} />
          </div>
          <h2 className="text-title-md text-pretty">{title}</h2>
        </header>

        <section className="flex flex-col gap-xs">
          <h3 className="text-label-md text-on-surface-muted">Phát hiện</h3>
          <p className="text-body-md text-pretty">{finding}</p>
        </section>

        {evidence.length > 0 || onAskChatbot ? (
          <section className="flex flex-col gap-xs">
            <h3 className="text-label-md text-on-surface-muted">Bằng chứng</h3>
            <div className="flex flex-wrap items-center gap-sm">
              {evidence.map((item) => (
                <StatPill key={item}>{item}</StatPill>
              ))}
              {onAskChatbot ? (
                <button
                  type="button"
                  onClick={onAskChatbot}
                  className="inline-flex cursor-pointer items-center gap-xs text-label-md text-primary underline hover:text-primary-hover"
                >
                  <MessageSquareIcon className="size-4 shrink-0" aria-hidden="true" />
                  Hỏi chatbot
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {method ? (
          <section className="flex flex-col gap-xs">
            <h3 className="text-label-md text-on-surface-muted">Cách tính</h3>
            <p className="flex items-center gap-xs text-label-md">
              <FlaskConicalIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
              {method.name}
            </p>
            <p className="text-body-md text-pretty text-on-surface-muted">{method.summary}</p>
            {method.details ? (
              <>
                <button
                  type="button"
                  aria-expanded={showDetails}
                  aria-controls={detailsId}
                  onClick={() => setShowDetails((open) => !open)}
                  className="inline-flex w-fit cursor-pointer items-center gap-xs text-label-md text-primary underline hover:text-primary-hover"
                >
                  Chi tiết kỹ thuật
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn("size-4 transition-transform", showDetails && "rotate-180")}
                  />
                </button>
                {showDetails ? (
                  <p
                    id={detailsId}
                    className="enter-up rounded-md bg-surface-muted p-3 text-body-md text-pretty text-on-surface-muted"
                  >
                    {method.details}
                  </p>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}

        <section className="flex flex-col gap-xs rounded-md bg-accent-container p-3">
          <h3 className="text-label-md text-on-accent-container">Nên làm</h3>
          <p className="text-title-md text-pretty text-on-accent-container">{action}</p>
        </section>
      </div>

      <footer className="flex flex-col gap-sm border-t border-outline pt-sm">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <div className="flex flex-col gap-xs">
            {impact ? (
              <>
                <span className="text-label-md text-on-surface-muted">Tác động ước tính</span>
                <span className="text-title-md text-success tabular-nums">{impact}</span>
              </>
            ) : note ? (
              <span className="text-label-md text-on-surface-muted">{note}</span>
            ) : null}
          </div>
          <div className="flex items-center gap-xs">
            {assumptions.length > 0 ? (
              <Button
                variant="ghost"
                aria-expanded={showAssumptions}
                aria-controls={assumptionsId}
                onClick={() => setShowAssumptions((open) => !open)}
              >
                Giả định
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn("transition-transform", showAssumptions && "rotate-180")}
                />
              </Button>
            ) : null}
            {onFeedback ? (
              <>
                <Button
                  variant="ghost"
                  aria-pressed={feedback === "useful"}
                  className={cn(feedback === "useful" && "bg-surface-muted text-on-surface")}
                  onClick={() => onFeedback("useful")}
                >
                  <ThumbsUpIcon
                    aria-hidden="true"
                    className={cn(feedback === "useful" && "feedback-pop")}
                  />
                  Hữu ích
                </Button>
                <Button
                  variant="ghost"
                  aria-pressed={feedback === "not_relevant"}
                  className={cn(feedback === "not_relevant" && "bg-surface-muted text-on-surface")}
                  onClick={() => onFeedback("not_relevant")}
                >
                  <ThumbsDownIcon
                    aria-hidden="true"
                    className={cn(feedback === "not_relevant" && "feedback-pop")}
                  />
                  Không phù hợp
                </Button>
              </>
            ) : null}
          </div>
        </div>
        {assumptions.length > 0 && showAssumptions ? (
          <ul
            id={assumptionsId}
            className="enter-up list-disc pl-lg text-body-md text-on-surface-muted"
          >
            {assumptions.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        ) : null}
      </footer>
    </article>
  );
}
