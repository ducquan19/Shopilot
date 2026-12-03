import type { Metadata } from "next";

import { LandingPage } from "@/features/auth/components/landing-page";

/** The tagline (DESIGN.md → Brand) only in the home page's title; app pages stay "<Page> · Shopilot". */
export const metadata: Metadata = { title: "Shopilot · Hỏi đúng. Bán chắc." };

export default function HomePage() {
  return <LandingPage />;
}
