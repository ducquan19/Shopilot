import { MessageSquareIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";

import { useChatSuggestions } from "../hooks/use-chat";

/** Empty chat: "Bạn muốn biết gì về cửa hàng?" with 4 suggested questions (DESIGN.md → Screens 3). */
export function ChatEmpty({ onAsk }: { onAsk: (question: string) => void }) {
  const suggestions = useChatSuggestions();
  return (
    <div className="flex flex-col items-center gap-lg py-xxl text-center">
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-primary-container text-primary">
        <MessageSquareIcon className="size-6" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-sm">
        <h2 className="text-headline-md">Bạn muốn biết gì về cửa hàng?</h2>
        <p className="text-body-md text-on-surface-muted">
          Chọn một câu hỏi gợi ý bên dưới hoặc nhập câu hỏi bằng tiếng Việt tự nhiên.
        </p>
      </div>
      <div className="grid w-full grid-cols-2 gap-md">
        {suggestions.isPending
          ? Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-16" />)
          : (suggestions.data ?? []).map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => onAsk(question)}
                className="cursor-pointer rounded-lg border border-outline bg-surface p-md text-left text-body-md text-on-surface shadow-card transition-colors hover:border-primary hover:bg-primary-container"
              >
                {question}
              </button>
            ))}
      </div>
    </div>
  );
}
