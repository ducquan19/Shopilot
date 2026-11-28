"use client";

import { type ReactNode, useEffect, useState } from "react";

/**
 * Starts the MSW browser worker, then renders its children so the first requests are intercepted.
 * Loaded only in the browser (next/dynamic, ssr: false) because msw/browser cannot run on the server.
 */
export function MockingGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void import("./browser")
      .then(({ startWorker }) => startWorker())
      .then(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return ready ? children : null;
}
