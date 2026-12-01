import { CheckIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const STEPS = ["1. Tải file", "2. Xác nhận cột", "3. Hoàn tất"] as const;

/** Import steps (DESIGN.md → Screens 6); `current` is 0-based. */
export function ImportStepper({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol aria-label="Các bước nhập dữ liệu" className="flex flex-wrap items-center gap-sm">
      {STEPS.map((step, index) => {
        const done = index < current || (index === current && current === 2);
        const active = index === current && !done;
        return (
          <li
            key={step}
            aria-current={index === current ? "step" : undefined}
            className={cn(
              "inline-flex items-center gap-xs rounded-full px-3 py-xs transition-colors",
              done && "bg-success-container text-label-md text-success",
              active && "bg-primary-container text-title-md text-primary",
              !done && !active && "bg-surface-muted text-body-md text-on-surface-muted",
            )}
          >
            {done ? <CheckIcon className="pop-in size-4" aria-hidden="true" /> : null}
            {step}
          </li>
        );
      })}
    </ol>
  );
}
