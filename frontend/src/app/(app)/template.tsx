import type { ReactNode } from "react";

import { PageTransition } from "@/components/motion/page-transition";

/** Remounts on every app navigation, so each page plays its enter transition. */
export default function AppTemplate({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
