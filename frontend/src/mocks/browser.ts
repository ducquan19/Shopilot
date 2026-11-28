import { setupWorker } from "msw/browser";

import { handlers } from "./handlers";

/** Browser worker, started by mocking-gate.tsx when NEXT_PUBLIC_API_MOCKING=enabled. */
export const worker = setupWorker(...handlers);

let starting: Promise<void> | null = null;

/** Start the worker once, even if React runs the effect twice (Strict Mode). */
export function startWorker(): Promise<void> {
  starting ??= worker.start({ onUnhandledFrame: "bypass" }).then(() => undefined);
  return starting;
}
