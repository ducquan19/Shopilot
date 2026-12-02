import { DatabaseIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";

import { AnswerCard } from "@/components/ui/answer-card";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";

import { dataUntil } from "../answer-format";
import type { Answer } from "../chat.types";
import { AnswerText } from "./answer-text";
import { AnswerVisual } from "./answer-visual";

type AnswerViewProps = {
  answer: Answer;
  question: string;
  onFollowUp: (question: string) => void;
  onShowCalculation: () => void;
  calculationOpen: boolean;
  onRetry: () => void;
};

/** One answer, by kind (contracts → Answer.kind). */
export function AnswerView({
  answer,
  question,
  onFollowUp,
  onShowCalculation,
  calculationOpen,
  onRetry,
}: AnswerViewProps) {
  if (answer.kind === "error") return <AnswerFailed onRetry={onRetry} />;

  const missing = answer.kind === "not_found" || answer.kind === "no_data";
  const visual = answer.visual ? (
    <AnswerVisual visual={answer.visual} label={question} />
  ) : missing && answer.availableData && answer.availableData.length > 0 ? (
    <div className="flex flex-col gap-sm">
      <p className="text-label-md text-on-surface-muted">Dữ liệu hiện có:</p>
      <div className="flex flex-wrap gap-sm">
        {answer.availableData.map((item) => (
          <Chip key={item}>{item}</Chip>
        ))}
      </div>
      <div>
        <Button variant="secondary" size="sm" asChild>
          <Link href="/data/upload">
            <DatabaseIcon aria-hidden="true" />
            Tải thêm dữ liệu
          </Link>
        </Button>
      </div>
    </div>
  ) : undefined;

  return (
    <AnswerCard
      meta={dataUntil(answer.anchor)}
      visual={visual}
      followUps={answer.followups}
      onFollowUp={onFollowUp}
      onShowCalculation={answer.kind === "answer" && answer.trace ? onShowCalculation : undefined}
      calculationOpen={calculationOpen}
    >
      <AnswerText text={answer.text} />
      {answer.isEstimate ? (
        <p className="pt-xs text-label-md text-on-surface-muted">Đây là số ước tính.</p>
      ) : null}
    </AnswerCard>
  );
}

/** System error: "Có lỗi, vui lòng thử lại" (F07), never a technical message. */
export function AnswerFailed({
  onRetry,
  message = GENERIC_ERROR_MESSAGE,
}: {
  onRetry: () => void;
  message?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-sm rounded-lg border border-outline bg-surface px-5 py-md shadow-card"
    >
      <p className="text-body-md text-danger">{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        <RotateCcwIcon aria-hidden="true" />
        Thử lại
      </Button>
    </div>
  );
}
