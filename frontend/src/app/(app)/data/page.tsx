import type { Metadata } from "next";

import { DataView } from "@/features/data/components/data-view";

export const metadata: Metadata = { title: "Dữ liệu · Shopilot" };

export default function DataPage() {
  return <DataView />;
}
