import type { Metadata } from "next";

import { UploadView } from "@/features/imports/components/upload-view";

export const metadata: Metadata = { title: "Tải dữ liệu · Shopilot" };

export default function UploadPage() {
  return <UploadView />;
}
