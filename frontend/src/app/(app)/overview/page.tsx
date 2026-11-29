import type { Metadata } from "next";

import { OverviewView } from "@/features/overview/components/overview-view";

export const metadata: Metadata = { title: "Tổng quan · Shopilot" };

export default function OverviewPage() {
  return <OverviewView />;
}
