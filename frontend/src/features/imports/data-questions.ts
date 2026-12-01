import type { ConfirmImportRequest, DataQuestion, QuestionAnswers } from "./imports.types";

/** Questions without a valid chosen option (domains §4.1: every question must be answered). */
export function unansweredQuestions(
  questions: readonly DataQuestion[],
  answers: QuestionAnswers,
): DataQuestion[] {
  return questions.filter(
    (question) => !question.options.some((option) => option.value === answers[question.id]),
  );
}

/**
 * `answers` for POST /imports/{batchId}/confirm: one per current question, or null while any is
 * unanswered. Answers to questions no longer asked are left out.
 */
export function buildAnswers(
  questions: readonly DataQuestion[],
  answers: QuestionAnswers,
): NonNullable<ConfirmImportRequest["answers"]> | null {
  if (unansweredQuestions(questions, answers).length > 0) return null;
  return questions.map((question) => ({
    questionId: question.id,
    option: answers[question.id] ?? "",
  }));
}
