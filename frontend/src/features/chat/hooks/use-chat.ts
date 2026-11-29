import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import { api, unwrap } from "@/lib/api";

/** 4 starter questions (F02, F07). */
export function useChatSuggestions() {
  return useQuery({
    queryKey: ["chat", "suggestions"],
    queryFn: () => unwrap(api.GET("/api/v1/chat/suggestions")),
    staleTime: Infinity,
  });
}

/**
 * Ask a question (F07). The conversation is created on the first question; follow-ups go to the
 * same conversation so the backend sends the previous turns as context.
 */
export function useAsk() {
  const conversationId = useRef<string | null>(null);
  return useMutation({
    mutationFn: async (question: string) => {
      if (!conversationId.current) {
        const conversation = await unwrap(api.POST("/api/v1/conversations"));
        if (!conversation) throw new Error("Conversation was not created");
        conversationId.current = conversation.id;
      }
      return unwrap(
        api.POST("/api/v1/conversations/{conversationId}/messages", {
          params: { path: { conversationId: conversationId.current } },
          body: { question },
        }),
      );
    },
  });
}

/** Up to 50 source rows of an answer (F08, "Xem dữ liệu gốc"). */
export function useSourceRows(messageId: string | null) {
  return useQuery({
    queryKey: ["chat", "source-rows", messageId],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/messages/{messageId}/source-rows", {
          params: { path: { messageId: messageId ?? "" } },
        }),
      ),
    enabled: messageId !== null,
  });
}
