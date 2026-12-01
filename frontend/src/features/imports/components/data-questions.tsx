"use client";

import { useId } from "react";

import { Card, CardCaption, CardHeader, CardTitle } from "@/components/ui/card";
import { RowSetTable } from "@/components/ui/row-set-table";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { DataQuestion, QuestionAnswers, StagedTable } from "../imports.types";

/** DESIGN.md / domains §4.1: at most 5 example rows per question. */
const MAX_EXAMPLES = 5;

type QuestionCardProps = {
  question: DataQuestion;
  tableNames: string;
  value: string | undefined;
  onChange: (option: string) => void;
};

function QuestionCard({ question, tableNames, value, onChange }: QuestionCardProps) {
  const promptId = useId();
  const name = useId();
  const meta = [
    tableNames,
    question.column ? `Cột ${question.column}` : null,
    `${formatNumber(question.affectedRows)} dòng bị ảnh hưởng`,
  ]
    .filter(Boolean)
    .join(" · ");
  const examples = {
    ...question.examples,
    rows: question.examples.rows.slice(0, MAX_EXAMPLES),
  };

  return (
    <Card aria-labelledby={promptId}>
      <div className="flex flex-col gap-xs">
        <h3 id={promptId} className="text-title-md">
          {question.prompt}
        </h3>
        <p className="text-label-md text-on-surface-muted">{meta}</p>
      </div>
      {examples.rows.length > 0 ? (
        <RowSetTable rowSet={examples} caption={`Ví dụ: ${question.prompt}`} />
      ) : null}
      <div role="radiogroup" aria-labelledby={promptId} className="flex flex-col gap-sm">
        {question.options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer items-start gap-sm rounded-md border px-md py-sm text-body-md transition-colors",
                checked
                  ? "border-primary bg-primary-container text-on-primary-container"
                  : "border-outline-strong bg-surface hover:bg-surface-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="mt-[3px] size-4 shrink-0 cursor-pointer accent-primary"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </Card>
  );
}

type DataQuestionsProps = {
  questions: readonly DataQuestion[];
  tables: readonly StagedTable[];
  answers: QuestionAnswers;
  onAnswer: (questionId: string, option: string) => void;
};

/** "Câu hỏi về dữ liệu" in the "Xác nhận cột" step (F04, domains §4.1). */
export function DataQuestions({ questions, tables, answers, onAnswer }: DataQuestionsProps) {
  const headingId = useId();
  if (questions.length === 0) return null;
  const names = new Map(tables.map((table) => [table.stagedTableId, table.name]));
  const answered = questions.filter((question) =>
    question.options.some((option) => option.value === answers[question.id]),
  ).length;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-md pt-sm">
      <CardHeader>
        <CardTitle id={headingId} className="text-headline-md">
          Câu hỏi về dữ liệu
        </CardTitle>
        <CardCaption>
          Đã trả lời {answered}/{questions.length}
        </CardCaption>
      </CardHeader>
      {questions.map((question) => (
        <QuestionCard
          key={question.id}
          question={question}
          tableNames={question.stagedTableIds
            .map((id) => names.get(id))
            .filter(Boolean)
            .join(", ")}
          value={answers[question.id]}
          onChange={(option) => onAnswer(question.id, option)}
        />
      ))}
    </section>
  );
}
