import { cn } from "@/lib/utils";

/** DESIGN.md → code-block: SQL in "Cách tính", JetBrains Mono, scrolls horizontally. */
export function CodeBlock({
  code,
  className,
  label = "Câu truy vấn",
}: {
  code: string;
  className?: string;
  label?: string;
}) {
  return (
    <pre
      aria-label={label}
      tabIndex={0}
      className={cn(
        "overflow-x-auto rounded-md bg-surface-muted p-3 font-mono text-code-sm text-on-surface",
        className,
      )}
    >
      <code>{code}</code>
    </pre>
  );
}
