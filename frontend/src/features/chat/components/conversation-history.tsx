"use client";

import { HistoryIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useConversations, useDeleteConversation } from "../hooks/use-chat";

type ConversationHistoryProps = {
  currentId: string | null;
  /** Called after the current conversation is deleted. */
  onCurrentDeleted: () => void;
};

/** "Lịch sử": reopen or delete earlier conversations (F11). A popover, since there is no sidebar. */
export function ConversationHistory({ currentId, onCurrentDeleted }: ConversationHistoryProps) {
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<{ id: string; title: string } | null>(null);
  const conversations = useConversations(open);
  const remove = useDeleteConversation();

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="secondary">
            <HistoryIcon aria-hidden="true" />
            Lịch sử
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[360px]" aria-label="Lịch sử hỏi đáp">
          {conversations.isPending ? (
            <div className="flex flex-col gap-sm p-xs" role="status" aria-label="Đang tải">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : conversations.isError ? (
            <p className="p-sm text-body-md text-danger">{GENERIC_ERROR_MESSAGE}</p>
          ) : (conversations.data ?? []).length === 0 ? (
            <p className="p-sm text-body-md text-on-surface-muted">Chưa có cuộc trò chuyện nào</p>
          ) : (
            <ul className="flex max-h-[360px] flex-col gap-xs overflow-y-auto">
              {(conversations.data ?? []).map((conversation) => {
                const title = conversation.title ?? "Cuộc trò chuyện mới";
                const current = conversation.id === currentId;
                return (
                  <li
                    key={conversation.id}
                    className={cn(
                      "flex items-center gap-xs rounded-md hover:bg-surface-muted",
                      current && "bg-primary-container",
                    )}
                  >
                    <Link
                      href={`/chat/${conversation.id}`}
                      aria-current={current ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className="flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-sm"
                    >
                      <span className="text-body-md text-on-surface">{title}</span>
                      <span className="text-label-md text-on-surface-muted">
                        {formatDateTime(conversation.createdAt)}
                      </span>
                    </Link>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={`Xóa “${title}”`}
                      onClick={() => setToDelete({ id: conversation.id, title })}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverContent>
      </Popover>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(next) => (next ? undefined : setToDelete(null))}
        title="Xóa cuộc trò chuyện?"
        description={toDelete ? `“${toDelete.title}” sẽ bị xóa vĩnh viễn.` : ""}
        confirmLabel="Xóa"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          const { id } = toDelete;
          remove.mutate(id, {
            onSuccess: () => {
              setToDelete(null);
              if (id === currentId) onCurrentDeleted();
            },
          });
        }}
      />
    </>
  );
}
