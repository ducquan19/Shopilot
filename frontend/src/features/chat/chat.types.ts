import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

export type Message = Schemas["Message"];
export type Answer = Schemas["Answer"];
export type Anchor = Schemas["Anchor"];
export type Trace = Schemas["Trace"];
export type Visual = Schemas["Visual"];
export type RowSet = Schemas["RowSet"];
export type ColumnSpec = Schemas["ColumnSpec"];

/** One question in the thread, with its answer once it arrives. */
export type Turn = {
  key: string;
  question: string;
  status: "pending" | "done" | "failed";
  message?: Message;
  /** Shown on a failed turn: a rate-limit message or the generic one. */
  errorMessage?: string;
};
