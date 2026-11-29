import type { Metadata } from "next";

import { RecommendationsView } from "@/features/recommendations/components/recommendations-view";

export const metadata: Metadata = { title: "Đề xuất · Shopilot" };

export default function RecommendationsPage() {
  return <RecommendationsView />;
}
