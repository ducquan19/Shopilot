"use client";

import { MessageSquareOffIcon } from "lucide-react";
import Link from "next/link";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonText } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";

import type { Turn } from "../chat.types";
import { useConversation } from "../hooks/use-chat";
import { ChatView } from "./chat-view";

/** /chat/[conversationId]: reopen a conversation and keep asking in it (F11). */
export function ConversationView({ conversationId }: { conversationId: string }) {
  const conversation = useConversation(conversationId);

  if (conversation.data) {
    const turns: Turn[] = conversation.data.messages.map((message) => ({
      key: message.id,
      question: message.question,
      status: "done",
      message,
    }));
    return <ChatView key={conversationId} conversationId={conversationId} initialTurns={turns} />;
  }

  const notFound = conversation.error instanceof ApiError && conversation.error.status === 404;
  return (
    <PageContainer>
      <PageHeader title="Hỏi đáp" />
      {conversation.isPending ? (
        <div className="mx-auto w-full max-w-[760px]" role="status" aria-label="Đang tải">
          <SkeletonText lines={6} />
        </div>
      ) : (
        <Card className="mx-auto w-full max-w-[760px]">
          {notFound ? (
            <EmptyState
              icon={MessageSquareOffIcon}
              title="Không tìm thấy cuộc trò chuyện này"
              action={
                <Button asChild>
                  <Link href="/chat">Cuộc trò chuyện mới</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState onRetry={() => void conversation.refetch()} />
          )}
        </Card>
      )}
    </PageContainer>
  );
}
