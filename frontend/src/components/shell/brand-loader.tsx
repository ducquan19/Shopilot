import { cn } from "@/lib/utils";

/**
 * Full-screen wait while the session loads: the Shopilot bag mark whose ember arrow draws
 * itself, holds and fades, in a loop (globals.css → .brand-loader-arrow). Reduced motion: the
 * mark, still. Replaces a bare spinner.
 */
export function BrandLoader({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Đang tải"
      className={cn("flex flex-col items-center", className)}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="size-14">
        <path
          d="M24 21v-4a8 8 0 0 1 16 0v4"
          fill="none"
          strokeWidth={4.5}
          strokeLinecap="round"
          className="stroke-logo-body"
        />
        <rect x={9} y={20} width={46} height={38} rx={9} className="fill-logo-body" />
        <path
          d="M18 48l9-8 6 5 12-12M38 33h7v7"
          fill="none"
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className="brand-loader-arrow stroke-logo-arrow"
        />
      </svg>
    </div>
  );
}
