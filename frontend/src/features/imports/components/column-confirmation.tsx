"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { errorCode, userMessage } from "@/lib/api-errors";

import { buildConfirmRequest, initialSelection, isTableReady } from "../column-mapping";
import { buildAnswers, unansweredQuestions } from "../data-questions";
import { useConfirmImport } from "../hooks/use-import-batch";
import type { ImportBatch, QuestionAnswers, SemanticRole, TableSelection } from "../imports.types";
import { DataQuestions } from "./data-questions";
import { StagedTableCard } from "./staged-table-card";

/** Status line of the sticky bar: the first thing still blocking the import. */
function pendingMessage(pendingTables: number, pendingQuestions: number, newRound: boolean) {
  if (pendingTables > 0) return `Còn ${pendingTables} bảng cần chọn vai trò`;
  if (pendingQuestions > 0) {
    return newRound
      ? `Có câu hỏi mới về dữ liệu — còn ${pendingQuestions} câu chưa trả lời`
      : `Còn ${pendingQuestions} câu hỏi về dữ liệu chưa trả lời`;
  }
  return "";
}

/** Step 2: review detected roles, answer data questions and import (F04, domains §4.1). */
export function ColumnConfirmation({ batch }: { batch: ImportBatch }) {
  const [selections, setSelections] = useState<Record<string, TableSelection>>(() =>
    Object.fromEntries(batch.tables.map((table) => [table.stagedTableId, initialSelection(table)])),
  );
  // Kept across rounds: a confirm that raises new questions keeps the earlier answers (F04).
  const [answers, setAnswers] = useState<QuestionAnswers>({});
  const confirm = useConfirmImport(batch.id);

  // New questions after a confirm are shown in place; bring the first unanswered one into view.
  const questionsRef = useRef<HTMLDivElement>(null);
  const [newRound, setNewRound] = useState(false);
  const questionCount = useRef(batch.questions.length);
  useEffect(() => {
    if (batch.questions.length > questionCount.current) {
      setNewRound(true);
      questionsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }
    questionCount.current = batch.questions.length;
  }, [batch.questions.length]);

  const roles = buildConfirmRequest(batch.tables, selections);
  const answerList = buildAnswers(batch.questions, answers);
  const request = roles && answerList ? { ...roles, answers: answerList } : null;
  const pendingQuestions = unansweredQuestions(batch.questions, answers).length;
  const needsConfirmation = batch.tables.some((table) => table.requiresConfirmation);
  const pendingTables = batch.tables.filter(
    (table) => !isTableReady(selections[table.stagedTableId] ?? {}),
  ).length;

  const setRole = (tableId: string, columnName: string, role: SemanticRole | null) =>
    setSelections((current) => ({
      ...current,
      [tableId]: { ...current[tableId], [columnName]: role },
    }));

  const submitError = confirm.isError
    ? errorCode(confirm.error) === "INVALID_BATCH_STATUS"
      ? userMessage(confirm.error, ["INVALID_BATCH_STATUS"])
      : userMessage(confirm.error, [
          "DUPLICATE_ROLE",
          "MISSING_CONFIRMATION",
          "MISSING_ANSWER",
          "INVALID_ANSWER",
        ])
    : null;

  return (
    <div className="enter-stagger flex flex-col gap-md pb-xxl">
      {batch.tables.map((table) => (
        <StagedTableCard
          key={table.stagedTableId}
          table={table}
          selection={selections[table.stagedTableId] ?? {}}
          onRoleChange={(column, role) => setRole(table.stagedTableId, column, role)}
        />
      ))}

      <div ref={questionsRef} className="scroll-mt-20">
        <DataQuestions
          questions={batch.questions}
          tables={batch.tables}
          answers={answers}
          onAnswer={(questionId, option) =>
            setAnswers((current) => ({ ...current, [questionId]: option }))
          }
        />
      </div>

      <div className="sticky bottom-0 z-10 -mx-xs flex flex-wrap items-center justify-between gap-md rounded-lg border border-outline bg-surface px-lg py-md shadow-overlay">
        <p className="text-body-md text-on-surface-muted" role="status">
          {submitError ?? pendingMessage(pendingTables, pendingQuestions, newRound)}
        </p>
        <div className="flex gap-sm">
          <Button variant="secondary" asChild>
            <Link href="/data/upload">Quay lại</Link>
          </Button>
          <Button
            disabled={!request || confirm.isPending}
            aria-busy={confirm.isPending}
            onClick={() => request && confirm.mutate(request)}
          >
            {confirm.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {needsConfirmation ? "Xác nhận và nhập" : "Xác nhận tất cả"}
          </Button>
        </div>
      </div>
    </div>
  );
}
