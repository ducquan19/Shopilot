import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { api, unwrap } from "@/lib/api";

const conversationsKey = ["chat", "conversations"] as const;

/** 4 starter questions (F02, F07). */
export function useChatSuggestions() {
  return useQuery({
    queryKey: ["chat", "suggestions"],
    queryFn: () => unwrap(api.GET("/api/v1/chat/suggestions")),
    staleTime: Infinity,
  });
}

/**
 * Ask a question (F07). Without a conversation, one is created on the first question and
 * `onConversationCreated` is called; follow-ups go to the same conversation so the backend sends
 * the previous turns as context.
 */
export function useAsk(
  initialConversationId: string | null,
  onConversationCreated?: (conversationId: string) => void,
) {
  const queryClient = useQueryClient();
  const conversationId = useRef<string | null>(initialConversationId);
  const mutation = useMutation({
    mutationFn: async (question: string) => {
      if (!conversationId.current) {
        const conversation = await unwrap(api.POST("/api/v1/conversations"));
        if (!conversation) throw new Error("Conversation was not created");
        conversationId.current = conversation.id;
        onConversationCreated?.(conversation.id);
      }
      return unwrap(
        api.POST("/api/v1/conversations/{conversationId}/messages", {
          params: { path: { conversationId: conversationId.current } },
          body: { question },
        }),
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationsKey }),
  });
  /** Start over: the next question creates a new conversation. */
  const startNew = () => {
    conversationId.current = null;
  };
  return { ...mutation, startNew };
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

/** Conversation list, newest first (F11). */
export function useConversations(enabled = true) {
  return useQuery({
    queryKey: conversationsKey,
    queryFn: () => unwrap(api.GET("/api/v1/conversations")),
    enabled,
  });
}

/** One conversation with all its messages (F11, reopen). */
export function useConversation(conversationId: string) {
  return useQuery({
    queryKey: [...conversationsKey, conversationId],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/conversations/{conversationId}", {
          params: { path: { conversationId } },
        }),
      ),
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { response } = await api.DELETE("/api/v1/conversations/{conversationId}", {
        params: { path: { conversationId } },
      });
      // Already gone (404) counts as deleted.
      if (!response.ok && response.status !== 404)
        throw new Error(`Delete failed: ${response.status}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationsKey }),
  });
}
