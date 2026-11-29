import { CalendarIcon, ChevronRightIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "@/lib/utils";

import { ChipButton } from "./chip";

type AnswerCardProps = {
  /** Answer sentence; wrap numbers in <strong> (DESIGN.md: numbers inside sentences are bold). */
  children: React.ReactNode;
  /** Optional chart or table under the text. */
  visual?: React.ReactNode;
  /** e.g. "Dữ liệu đến 15/11/2026". */
  meta?: string;
  /** Up to 3 follow-up questions. */
  followUps?: readonly string[];
  onFollowUp?: (question: string) => void;
  /** Shows "Xem cách tính"; `calculationOpen` marks it pressed. */
  onShowCalculation?: () => void;
  calculationOpen?: boolean;
  className?: string;
};

/** DESIGN.md → answer-card (left-aligned). */
export function AnswerCard({
  children,
  visual,
  meta,
  followUps = [],
  onFollowUp,
  onShowCalculation,
  calculationOpen = false,
  className,
}: AnswerCardProps) {
  return (
    <article
      className={cn(
        "flex flex-col gap-md rounded-lg border border-outline bg-surface px-5 py-md shadow-card",
        className,
      )}
    >
      <div className="text-body-md text-pretty text-on-surface [&_strong]:font-semibold [&_strong]:tabular-nums">
        {children}
      </div>
      {visual}
      {meta || onShowCalculation ? (
        <div className="flex flex-wrap items-center justify-between gap-sm border-t border-outline pt-sm">
          {meta ? (
            <span className="flex items-center gap-xs text-label-md text-on-surface-muted">
              <CalendarIcon className="size-4 shrink-0" aria-hidden="true" />
              {meta}
            </span>
          ) : (
            <span />
          )}
          {onShowCalculation ? (
            <button
              type="button"
              aria-pressed={calculationOpen}
              onClick={onShowCalculation}
              className={cn(
                "inline-flex cursor-pointer items-center gap-xs rounded-md border px-3 py-xs text-title-md text-primary transition-colors",
                calculationOpen
                  ? "border-primary bg-primary-container"
                  : "border-transparent hover:bg-primary-container",
              )}
            >
              Xem cách tính
              <ChevronRightIcon className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
      {followUps.length > 0 ? (
        <div className="flex flex-wrap items-center gap-sm">
          {followUps.slice(0, 3).map((question) => (
            <ChipButton key={question} onClick={() => onFollowUp?.(question)}>
              {question}
            </ChipButton>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/** Loading state of an answer: three animated dots + "Đang phân tích…". */
export function AnswerLoading({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "inline-flex items-center gap-sm self-start rounded-lg border border-outline bg-surface px-5 py-3 shadow-card",
        className,
      )}
    >
      <span className="flex items-center gap-xs" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="inline-block size-2 animate-typing-dot rounded-full bg-primary"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
      <span className="text-body-md text-on-surface-muted">Đang phân tích…</span>
    </div>
  );
}
