"use client";

import { CheckIcon, Loader2Icon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useResolveProductGroup, useSuggestedProductGroups } from "../hooks/use-product-groups";
import type { ProductGroup } from "../imports.types";

function GroupCard({ group }: { group: ProductGroup }) {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const resolve = useResolveProductGroup();
  const remaining = group.members.length - excluded.size;

  const toggle = (memberId: string) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });

  return (
    <li className="flex flex-col gap-md rounded-lg border border-outline bg-surface p-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h3 className="text-title-md">{group.displayName}</h3>
        <span className="rounded-full bg-success-container px-sm py-0.5 text-label-md text-success">
          Độ tin cậy: {formatPercent(Math.round(group.confidence * 100))}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-outline rounded-md border border-outline">
        {group.members.map((member) => {
          const removed = excluded.has(member.id);
          // A group needs at least 2 names (contracts → accept).
          const canRemove = removed || remaining > 2;
          return (
            <li key={member.id} className="flex items-center justify-between gap-sm px-3 py-sm">
              <span className={cn("text-body-md", removed && "text-on-surface-muted line-through")}>
                {member.name}
              </span>
              <span className="flex shrink-0 items-center gap-sm">
                <Chip>{member.sourceName}</Chip>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={!canRemove || resolve.isPending}
                  aria-pressed={removed}
                  aria-label={
                    removed ? `Giữ “${member.name}” trong nhóm` : `Bỏ “${member.name}” khỏi nhóm`
                  }
                  onClick={() => toggle(member.id)}
                >
                  {removed ? <CheckIcon aria-hidden="true" /> : <XIcon aria-hidden="true" />}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {resolve.isError ? (
        <p role="alert" className="text-label-md text-danger">
          {GENERIC_ERROR_MESSAGE}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-sm">
        <Button
          variant="secondary"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ type: "reject", groupId: group.id })}
        >
          Không phải cùng sản phẩm
        </Button>
        <Button
          disabled={resolve.isPending}
          aria-busy={resolve.isPending}
          onClick={() =>
            resolve.mutate({ type: "accept", groupId: group.id, excludeMemberIds: [...excluded] })
          }
        >
          {resolve.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
          Đồng ý
        </Button>
      </div>
    </li>
  );
}

/** "Ghép sản phẩm trùng tên" (F05): accept, remove a name, or reject each suggested group. */
export function ProductMergeDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const groups = useSuggestedProductGroups(open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-4rem)] max-w-[640px] overflow-hidden">
        <DialogHeader>
          <DialogTitle>Ghép sản phẩm trùng tên</DialogTitle>
          <DialogDescription>
            Các tên dưới đây có vẻ là cùng một sản phẩm. Xác nhận một lần, Shopilot sẽ tính gộp ở
            mọi nơi.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-lg overflow-y-auto px-lg">
          {groups.isPending ? (
            <div className="flex flex-col gap-md" role="status" aria-label="Đang tải">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : groups.isError ? (
            <ErrorState onRetry={() => void groups.refetch()} />
          ) : (groups.data ?? []).length === 0 ? (
            <EmptyState icon={CheckIcon} title="Đã xác nhận tất cả nhóm sản phẩm" />
          ) : (
            <ul className="flex flex-col gap-md">
              {(groups.data ?? []).map((group) => (
                <GroupCard key={group.id} group={group} />
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
