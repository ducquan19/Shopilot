import type { Metadata } from "next";
import { Suspense } from "react";

import { ChatView } from "@/features/chat/components/chat-view";

export const metadata: Metadata = { title: "Hỏi đáp · Shopilot" };

export default function ChatPage() {
  // useSearchParams (prefilled question) needs a Suspense boundary.
  return (
    <Suspense>
      <ChatView />
    </Suspense>
  );
}
