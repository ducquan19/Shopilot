import type {
  ConfirmImportRequest,
  SemanticRole,
  StagedColumn,
  StagedTable,
  TableSelection,
} from "./imports.types";

/**
 * Columns detected with less confidence than this are highlighted for review. Matches the
 * green band of the confidence bar (DESIGN.md → Confidence bar: green ≥ 90%).
 */
export const REVIEW_CONFIDENCE = 0.9;

/**
 * Starting choice for a column: the detected role; no role if nothing was detected; and
 * "not chosen yet" when nothing was detected but the column is a candidate for some role.
 */
export function initialChoice(column: StagedColumn): SemanticRole | null | undefined {
  if (column.detectedRole) return column.detectedRole;
  return column.candidateFor.length > 0 ? undefined : null;
}

export function initialSelection(table: StagedTable): TableSelection {
  return Object.fromEntries(table.columns.map((column) => [column.name, initialChoice(column)]));
}

/** Roles chosen for more than one column (each role at most once per table, domains §3). */
export function duplicateRoles(selection: TableSelection): SemanticRole[] {
  const counts = new Map<SemanticRole, number>();
  for (const role of Object.values(selection)) {
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([role]) => role);
}

export function unresolvedColumns(selection: TableSelection): string[] {
  return Object.entries(selection)
    .filter(([, role]) => role === undefined)
    .map(([name]) => name);
}

/** Groups of columns competing for one role that the user still has to settle. */
export function roleConflicts(
  table: StagedTable,
  selection: TableSelection,
): { role: SemanticRole; columns: string[] }[] {
  const duplicates = new Set(duplicateRoles(selection));
  const roles = new Set<SemanticRole>();
  for (const column of table.columns) {
    const chosen = selection[column.name];
    if (chosen) roles.add(chosen);
    if (chosen === undefined) column.candidateFor.forEach((role) => roles.add(role));
  }

  const conflicts: { role: SemanticRole; columns: string[] }[] = [];
  for (const role of roles) {
    const columns = table.columns
      .filter((column) => {
        const chosen = selection[column.name];
        return chosen === role || (chosen === undefined && column.candidateFor.includes(role));
      })
      .map((column) => column.name);
    const open = columns.some((name) => selection[name] === undefined) || duplicates.has(role);
    if (columns.length > 1 && open) conflicts.push({ role, columns });
  }
  return conflicts;
}

/** A column is highlighted when it needs the user's attention. */
export function needsReview(column: StagedColumn, selection: TableSelection): boolean {
  const chosen = selection[column.name];
  if (chosen === undefined) return true;
  if (chosen && duplicateRoles(selection).includes(chosen)) return true;
  return column.confidence < REVIEW_CONFIDENCE || column.candidateFor.length > 0;
}

export function isTableReady(selection: TableSelection): boolean {
  return unresolvedColumns(selection).length === 0 && duplicateRoles(selection).length === 0;
}

/** Body of POST /imports/{batchId}/confirm with every table's chosen roles. */
export function buildConfirmRequest(
  tables: readonly StagedTable[],
  selections: Record<string, TableSelection>,
): ConfirmImportRequest | null {
  const result: ConfirmImportRequest = { tables: [] };
  for (const table of tables) {
    const selection = selections[table.stagedTableId] ?? initialSelection(table);
    if (!isTableReady(selection)) return null;
    result.tables.push({
      stagedTableId: table.stagedTableId,
      columns: table.columns.map((column) => ({
        name: column.name,
        role: selection[column.name] ?? null,
      })),
    });
  }
  return result;
}
