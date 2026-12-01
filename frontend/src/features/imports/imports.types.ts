import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

export type ImportBatch = Schemas["ImportBatch"];
export type ImportStatus = Schemas["ImportStatus"];
export type StagedTable = Schemas["StagedTable"];
export type StagedColumn = Schemas["StagedColumn"];
export type SemanticRole = Schemas["SemanticRole"];
export type TableKind = Schemas["TableKind"];
export type ImportReport = Schemas["ImportReport"];
export type ConfirmImportRequest = Schemas["ConfirmImportRequest"];
export type ProductGroup = Schemas["ProductGroup"];
export type DataQuestion = Schemas["DataQuestion"];

/** Chosen option value per question id (F04 data questions). */
export type QuestionAnswers = Record<string, string>;

/** A column's chosen role: a role, `null` ("Không có vai trò"), or `undefined` (not chosen yet). */
export type RoleChoice = SemanticRole | null | undefined;

/** Chosen roles per column name, for one staged table. */
export type TableSelection = Record<string, RoleChoice>;
