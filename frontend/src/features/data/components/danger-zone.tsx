"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { useMe } from "@/lib/session";

import { useDeleteWorkspace } from "../hooks/use-data";

/** "Vùng nguy hiểm" → "Xóa workspace" with type-to-confirm (F06, DESIGN.md → Screens 7). */
export function DangerZone() {
  const me = useMe();
  const remove = useDeleteWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const name = me.data?.workspace.name;

  return (
    <Card className="border-danger">
      <CardHeader>
        <CardTitle>Vùng nguy hiểm</CardTitle>
      </CardHeader>
      <p className="text-body-md text-on-surface-muted">
        Xóa toàn bộ dữ liệu, file gốc và lịch sử hỏi đáp của workspace này. Không thể hoàn tác.
      </p>
      <div>
        <Button variant="danger" disabled={!name} onClick={() => setOpen(true)}>
          Xóa workspace
        </Button>
      </div>
      {remove.isError ? (
        <p role="alert" className="text-label-md text-danger">
          {GENERIC_ERROR_MESSAGE}
        </p>
      ) : null}
      {name ? (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Xóa workspace?"
          description={`Toàn bộ dữ liệu, file gốc và lịch sử hỏi đáp sẽ bị xóa vĩnh viễn. Nhập tên workspace "${name}" để xác nhận.`}
          confirmText={name}
          confirmTextLabel="Tên workspace"
          confirmLabel="Xóa vĩnh viễn"
          destructive
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(name, {
              onSuccess: () => {
                const demo = me.data?.user.role === "demo";
                setOpen(false);
                queryClient.clear();
                // Demo users are signed out; owners get an empty workspace (contracts → DELETE /workspace).
                router.replace(demo ? "/" : "/data/upload");
              },
              onError: () => setOpen(false),
            })
          }
        />
      ) : null}
    </Card>
  );
}
