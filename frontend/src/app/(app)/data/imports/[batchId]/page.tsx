import type { Metadata } from "next";

import { ImportBatchView } from "@/features/imports/components/import-batch-view";

export const metadata: Metadata = { title: "Xác nhận cột · Shopilot" };

export default async function ImportBatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  return <ImportBatchView batchId={batchId} />;
}
