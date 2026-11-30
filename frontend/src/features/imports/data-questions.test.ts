import { buildAnswers, unansweredQuestions } from "./data-questions";
import type { DataQuestion } from "./imports.types";

function question(id: string): DataQuestion {
  return {
    id,
    type: "duplicate_rows",
    prompt: `Câu hỏi ${id}`,
    stagedTableIds: ["st-1"],
    affectedRows: 2,
    examples: { columns: [], rows: [] },
    options: [
      { value: "drop", label: "Bị trùng, chỉ giữ một dòng" },
      { value: "keep", label: "Là các lần bán riêng, giữ tất cả" },
    ],
  };
}

describe("data question answers (F04, domains §4.1)", () => {
  const questions = [question("q1"), question("q2")];

  test.each([
    ["nothing answered", {}, ["q1", "q2"]],
    ["one answered", { q1: "drop" }, ["q2"]],
    ["unknown option", { q1: "drop", q2: "maybe" }, ["q2"]],
    ["all answered", { q1: "drop", q2: "keep" }, []],
  ])("unanswered: %s", (_name, answers, expected) => {
    expect(unansweredQuestions(questions, answers).map((item) => item.id)).toEqual(expected);
  });

  it("is null until every question is answered", () => {
    expect(buildAnswers(questions, { q1: "drop" })).toBeNull();
  });

  it("sends one answer per current question and drops answers to questions no longer asked", () => {
    expect(buildAnswers(questions, { q1: "drop", q2: "keep", old: "keep" })).toEqual([
      { questionId: "q1", option: "drop" },
      { questionId: "q2", option: "keep" },
    ]);
  });

  it("is an empty list when there are no questions", () => {
    expect(buildAnswers([], {})).toEqual([]);
  });
});
