import { ChartColumnIcon } from "lucide-react";
import Link from "next/link";

/** "Shopilot" wordmark with the teal mark. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="flex shrink-0 items-center gap-sm rounded-md"
      aria-label="Shopilot"
    >
      <span className="inline-flex size-8 items-center justify-center rounded-md bg-primary text-on-primary">
        <ChartColumnIcon className="size-5" aria-hidden="true" />
      </span>
      <span className="text-headline-md">Shopilot</span>
    </Link>
  );
}
