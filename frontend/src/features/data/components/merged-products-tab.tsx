"use client";

import type { components } from "@shopilot/api-types";
import { Undo2Icon, UnlinkIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonTable } from "@/components/ui/skeleton";

import { useMergedGroups, useUndoGroup } from "../hooks/use-data";

type Group = components["schemas"]["ProductGroup"];

function sources(group: Group): string {
  return [...new Set(group.members.map((member) => member.sourceName))].join(", ");
}

/** "Sản phẩm đã ghép": confirmed groups that can be undone (F05, F06). */
export function MergedProductsTab() {
  const groups = useMergedGroups();
  const undo = useUndoGroup();
  const [toUndo, setToUndo] = useState<Group | null>(null);

  if (groups.isPending) return <SkeletonTable rows={2} />;
  if (groups.isError) return <ErrorState onRetry={() => void groups.refetch()} />;
  const list = groups.data ?? [];
  if (list.length === 0) {
    return <EmptyState icon={UnlinkIcon} title="Chưa có sản phẩm nào được ghép" />;
  }

  return (
    <div className="flex flex-col gap-md">
      <p className="text-body-md text-on-surface-muted">
        Các nhóm sản phẩm đã được gộp tên từ nhiều kênh bán hàng.
      </p>
      <ul className="enter-stagger flex flex-col gap-sm">
        {list.map((group) => (
          <li
            key={group.id}
            className="flex items-start justify-between gap-md rounded-lg border border-outline bg-surface p-md"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-sm">
              <div className="flex flex-col gap-xs">
                <h3 className="text-title-md">{group.displayName}</h3>
                <p className="text-label-md text-on-surface-muted">
                  {group.members.length} tên biến thể ({sources(group)})
                </p>
              </div>
              <ul className="flex flex-wrap gap-xs">
                {group.members.map((member) => (
                  <li key={member.id}>
                    <Chip>{member.name}</Chip>
                  </li>
                ))}
              </ul>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => setToUndo(group)}
            >
              <Undo2Icon aria-hidden="true" />
              Bỏ ghép
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={toUndo !== null}
        onOpenChange={(open) => (open ? undefined : setToUndo(null))}
        title="Bỏ ghép nhóm sản phẩm?"
        description={
          toUndo
            ? `Các tên trong nhóm “${toUndo.displayName}” sẽ được tính là sản phẩm riêng như trước.`
            : ""
        }
        confirmLabel="Bỏ ghép"
        pending={undo.isPending}
        onConfirm={() => toUndo && undo.mutate(toUndo.id, { onSettled: () => setToUndo(null) })}
      />
    </div>
  );
}
