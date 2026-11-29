import {
  buildConfirmRequest,
  duplicateRoles,
  initialChoice,
  initialSelection,
  isTableReady,
  needsReview,
  roleConflicts,
} from "./column-mapping";
import type { StagedColumn, StagedTable, TableSelection } from "./imports.types";

function column(overrides: Partial<StagedColumn> & Pick<StagedColumn, "name">): StagedColumn {
  return {
    dataType: "text",
    samples: [],
    detectedRole: null,
    confidence: 0.95,
    candidateFor: [],
    ...overrides,
  };
}

// DESIGN.md → Screens 6: two columns could be "Số tiền".
const shopee: StagedTable = {
  stagedTableId: "st-1",
  fileName: "don-hang-shopee-T10.xlsx",
  sheetName: "Orders",
  name: "Shopee - Đơn hàng",
  kind: "transaction",
  requiresConfirmation: true,
  warnings: [],
  columns: [
    column({ name: "Mã đơn hàng", detectedRole: "record_id", confidence: 0.98 }),
    column({ name: "Tổng giá trị đơn hàng (VND)", detectedRole: "amount", confidence: 0.62 }),
    column({
      name: "Tổng số tiền người mua thanh toán",
      confidence: 0.58,
      candidateFor: ["amount"],
    }),
    column({ name: "Ghi chú", confidence: 0 }),
  ],
};

describe("initialChoice", () => {
  test.each([
    ["detected-role", column({ name: "a", detectedRole: "product" }), "product"],
    [
      "candidate-without-role-is-unresolved",
      column({ name: "b", candidateFor: ["amount"] }),
      undefined,
    ],
    ["no-role-no-candidate", column({ name: "c" }), null],
  ])("%s", (_id, value, expected) => {
    expect(initialChoice(value)).toBe(expected);
  });
});

describe("selection rules (F04, domains §3)", () => {
  const start = initialSelection(shopee);
  const pickedOther: TableSelection = { ...start, "Tổng số tiền người mua thanh toán": null };
  const pickedBoth: TableSelection = { ...start, "Tổng số tiền người mua thanh toán": "amount" };
  const swapped: TableSelection = {
    ...start,
    "Tổng giá trị đơn hàng (VND)": null,
    "Tổng số tiền người mua thanh toán": "amount",
  };

  test.each([
    ["initial-has-open-conflict", start, false, [], ["amount"]],
    ["second-column-set-to-no-role", pickedOther, true, [], []],
    ["both-columns-amount-is-duplicate", pickedBoth, false, ["amount"], ["amount"]],
    ["swap-amount-column", swapped, true, [], []],
  ] as const)("%s", (_id, selection, ready, duplicates, conflictRoles) => {
    expect(isTableReady(selection)).toBe(ready);
    expect(duplicateRoles(selection)).toEqual(duplicates);
    expect(roleConflicts(shopee, selection).map((conflict) => conflict.role)).toEqual(
      conflictRoles,
    );
  });

  it("names both competing columns in the conflict", () => {
    expect(roleConflicts(shopee, start)).toEqual([
      {
        role: "amount",
        columns: ["Tổng giá trị đơn hàng (VND)", "Tổng số tiền người mua thanh toán"],
      },
    ]);
  });

  test.each([
    ["confident-column", "Mã đơn hàng", false],
    ["low-confidence-column", "Tổng giá trị đơn hàng (VND)", true],
    ["unresolved-column", "Tổng số tiền người mua thanh toán", true],
  ])("needsReview %s", (_id, name, expected) => {
    const target = shopee.columns.find((item) => item.name === name);
    expect(target && needsReview(target, start)).toBe(expected);
  });
});

describe("buildConfirmRequest", () => {
  it("returns null while a table is not ready", () => {
    expect(buildConfirmRequest([shopee], {})).toBeNull();
  });

  it("sends every column, with null for no role", () => {
    const selection = { ...initialSelection(shopee), "Tổng số tiền người mua thanh toán": null };
    expect(buildConfirmRequest([shopee], { "st-1": selection })).toEqual({
      tables: [
        {
          stagedTableId: "st-1",
          columns: [
            { name: "Mã đơn hàng", role: "record_id" },
            { name: "Tổng giá trị đơn hàng (VND)", role: "amount" },
            { name: "Tổng số tiền người mua thanh toán", role: null },
            { name: "Ghi chú", role: null },
          ],
        },
      ],
    });
  });
});
