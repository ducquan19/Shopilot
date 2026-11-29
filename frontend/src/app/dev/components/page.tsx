import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Showcase } from "./showcase";

export const metadata: Metadata = { title: "Components · Shopilot" };

/** Component gallery for development (SHP-024). Not available in production builds. */
export default function DevComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Showcase />;
}
