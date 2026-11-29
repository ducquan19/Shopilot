"use client";

import { useId, useState } from "react";

import { Button } from "./button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./dialog";
import { Input } from "./input";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  /** Destructive dialogs use the red button. */
  destructive?: boolean;
  /** Type-to-confirm: the confirm button stays disabled until the user types exactly this text. */
  confirmText?: string;
  /** Label of the type-to-confirm input. */
  confirmTextLabel?: string;
  pending?: boolean;
};

/**
 * DESIGN.md → Dialogs. Example (Dữ liệu → "Xóa workspace?"): confirmText "Shop mẫu",
 * confirmLabel "Xóa vĩnh viễn", cancelLabel "Hủy".
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Hủy",
  onConfirm,
  destructive = false,
  confirmText,
  confirmTextLabel,
  pending = false,
}: ConfirmDialogProps) {
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const matches = confirmText === undefined || typed === confirmText;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped("");
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {confirmText !== undefined ? (
          <div className="flex flex-col gap-xs">
            {confirmTextLabel ? (
              <label htmlFor={inputId} className="text-label-md text-on-surface-muted">
                {confirmTextLabel}
              </label>
            ) : null}
            <Input
              id={inputId}
              value={typed}
              autoComplete="off"
              aria-label={confirmTextLabel ?? title}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">{cancelLabel}</Button>
          </DialogClose>
          <Button
            variant={destructive ? "danger" : "primary"}
            disabled={!matches || pending}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
