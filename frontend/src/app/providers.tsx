"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

import { makeQueryClient } from "@/lib/query-client";

// API mocking for frontend work before the backend exists (tasks/README.md → MSW).
const MockingGate =
  process.env.NEXT_PUBLIC_API_MOCKING === "enabled"
    ? dynamic(() => import("@/mocks/mocking-gate").then((m) => m.MockingGate), { ssr: false })
    : null;

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  const content = <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return MockingGate ? <MockingGate>{content}</MockingGate> : content;
}
