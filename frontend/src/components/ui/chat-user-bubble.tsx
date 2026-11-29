import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** DESIGN.md → chat-user-bubble: right-aligned, teal-tinted. */
export function ChatUserBubble({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex justify-end", className)}>
      <p className="max-w-[85%] rounded-lg bg-primary-container px-md py-3 text-body-md text-pretty text-on-primary-container">
        {children}
      </p>
    </div>
  );
}
