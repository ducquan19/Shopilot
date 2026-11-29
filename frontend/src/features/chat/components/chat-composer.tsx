"use client";

import { SendHorizontalIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

const MAX_LENGTH = 500;

type ChatComposerProps = {
  onSubmit: (question: string) => void;
  disabled: boolean;
  /** Prefilled question (e.g. from "Hỏi chatbot" on a recommendation). */
  initialValue?: string;
};

/** Question box with the round send button (DESIGN.md → Chat). */
export function ChatComposer({ onSubmit, disabled, initialValue = "" }: ChatComposerProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const question = value.trim();

  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [disabled]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!question || disabled) return;
    onSubmit(question);
    setValue("");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-xs">
      <div className="flex items-center gap-sm rounded-lg border border-outline-strong bg-surface p-sm shadow-card focus-within:border-primary">
        <input
          ref={inputRef}
          type="text"
          value={value}
          maxLength={MAX_LENGTH}
          onChange={(event) => setValue(event.target.value)}
          aria-label="Nhập câu hỏi về cửa hàng"
          placeholder="Hỏi gì đó về cửa hàng của bạn…"
          className="min-w-0 flex-1 bg-transparent px-sm py-sm text-body-md text-on-surface placeholder:text-on-surface-muted focus-visible:outline-none"
        />
        <button
          type="submit"
          aria-label="Gửi câu hỏi"
          disabled={!question || disabled}
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <SendHorizontalIcon className="size-5" aria-hidden="true" />
        </button>
      </div>
      <p className="px-xs text-label-md text-on-surface-muted">
        Shopilot chỉ trả lời từ dữ liệu bạn đã tải lên.
      </p>
    </form>
  );
}
