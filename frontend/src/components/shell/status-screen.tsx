import type * as React from "react";

import { cn } from "@/lib/utils";

import { Logo } from "./logo";

type StatusScreenProps = {
  /** Line illustration or icon above the title. */
  illustration: React.ReactNode;
  /** Small code above the title, e.g. "404". */
  eyebrow?: string;
  title: string;
  description?: string;
  /** Buttons / links. */
  actions?: React.ReactNode;
  /** Whole page with the logo on top (404, errors outside the app); otherwise inside the app shell. */
  fullPage?: boolean;
  /** `alert` for errors, so screen readers announce them. */
  role?: "alert";
};

/**
 * A page-level status (404, errors): illustration, title, one-line explanation, actions,
 * fading up 60ms apart (DESIGN.md → Shapes & Motion). Text is Vietnamese and never technical.
 */
export function StatusScreen({
  illustration,
  eyebrow,
  title,
  description,
  actions,
  fullPage = false,
  role,
}: StatusScreenProps) {
  const body = (
    <div
      role={role}
      className="enter-stagger flex w-full max-w-[480px] flex-col items-center gap-md text-center"
    >
      <div aria-hidden="true" className="flex justify-center">
        {illustration}
      </div>
      <div className="flex flex-col items-center gap-sm">
        {eyebrow ? (
          <p className="font-mono text-label-md tracking-[0.18em] text-primary">{eyebrow}</p>
        ) : null}
        <h1 className="text-headline-md text-balance">{title}</h1>
        {description ? (
          <p className="text-body-md text-pretty text-on-surface-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap justify-center gap-sm pt-sm">{actions}</div> : null}
    </div>
  );

  if (!fullPage) {
    return <div className="flex flex-1 items-center justify-center px-lg py-3xl">{body}</div>;
  }

  return (
    <main className={cn("flex min-h-screen flex-col gap-xl bg-background p-md sm:p-xl")}>
      <header>
        <Logo />
      </header>
      <div className="flex flex-1 items-center justify-center pb-3xl">{body}</div>
    </main>
  );
}
