import type { Metadata } from "next";
import { Suspense } from "react";

import { ConversationView } from "@/features/chat/components/conversation-view";

export const metadata: Metadata = { title: "Hỏi đáp · Shopilot" };

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return (
    <Suspense>
      <ConversationView conversationId={conversationId} />
    </Suspense>
  );
}
