"use client";

import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { useSuggestedProductGroups } from "../hooks/use-product-groups";
import type { ImportBatch } from "../imports.types";
import { ImportReportTable } from "./import-report";
import { ProductMergeDialog } from "./product-merge-dialog";

/** Step 3: report and the product-merge notice (F03, F05). */
export function ImportCompleted({ batch }: { batch: ImportBatch }) {
  const [mergeOpen, setMergeOpen] = useState(false);
  const groups = useSuggestedProductGroups();
  const suggestions = groups.data?.length ?? batch.report?.productGroupSuggestions ?? 0;

  return (
    <div className="flex flex-col gap-md">
      <Card>
        <div className="flex items-center gap-sm">
          <CircleCheckIcon className="pop-in size-6 text-success" aria-hidden="true" />
          <h2 className="text-headline-md">Nhập dữ liệu xong</h2>
        </div>
        {batch.report ? <ImportReportTable report={batch.report} /> : null}
      </Card>

      {suggestions > 0 ? (
        <div
          role="status"
          style={{ ["--base" as string]: 2 }}
          className="enter-up flex flex-wrap items-center justify-between gap-md rounded-lg border border-accent bg-accent-container px-lg py-md text-on-accent-container"
        >
          <p className="flex items-center gap-sm text-title-md">
            <TriangleAlertIcon className="size-5 shrink-0" aria-hidden="true" />
            Có {suggestions} nhóm sản phẩm có thể trùng
          </p>
          <Button variant="secondary" onClick={() => setMergeOpen(true)}>
            Xem và xác nhận
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-sm">
        <Button asChild>
          <Link href="/overview">Xem tổng quan</Link>
        </Button>
        <Button variant="secondary" asChild>
          <Link href="/data/upload">Tải thêm file</Link>
        </Button>
      </div>

      <ProductMergeDialog open={mergeOpen} onOpenChange={setMergeOpen} />
    </div>
  );
}
