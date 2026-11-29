import { cn } from "@/lib/utils";

import type { RoleChoice, SemanticRole } from "../imports.types";
import { NO_ROLE_LABEL, PICK_ROLE_LABEL, ROLE_LABELS, ROLE_ORDER } from "@/lib/role-labels";

const NONE = "__none__";
const UNSET = "__unset__";

type RoleSelectProps = {
  columnName: string;
  value: RoleChoice;
  onChange: (role: SemanticRole | null) => void;
  /** Visual state: highlighted for review, or invalid (duplicate / not chosen). */
  tone?: "default" | "review" | "invalid";
};

function isRole(value: string): value is SemanticRole {
  return (ROLE_ORDER as readonly string[]).includes(value);
}

/** Native dropdown of roles + "Không có vai trò"; "Chọn vai trò…" while not chosen. */
export function RoleSelect({ columnName, value, onChange, tone = "default" }: RoleSelectProps) {
  const current = value === undefined ? UNSET : value === null ? NONE : value;
  return (
    <select
      aria-label={`Vai trò cho ${columnName}`}
      aria-invalid={tone === "invalid" ? true : undefined}
      value={current}
      onChange={(event) => {
        const next = event.target.value;
        if (next === NONE) onChange(null);
        else if (isRole(next)) onChange(next);
      }}
      className={cn(
        "h-10 w-56 cursor-pointer rounded-md border bg-surface px-3 text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-none",
        tone === "default" && "border-outline-strong",
        tone === "review" && "border-accent",
        tone === "invalid" && "border-danger",
        value === null && "text-on-surface-muted",
      )}
    >
      {value === undefined ? (
        <option value={UNSET} disabled>
          {PICK_ROLE_LABEL}
        </option>
      ) : null}
      {ROLE_ORDER.map((role) => (
        <option key={role} value={role}>
          {ROLE_LABELS[role]}
        </option>
      ))}
      <option value={NONE}>{NO_ROLE_LABEL}</option>
    </select>
  );
}
