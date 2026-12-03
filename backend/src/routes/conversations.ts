import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, exists, isNotNull } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

import type { components } from "@shopilot/api-types";

import type { AiServicesChatClient } from "../clients/ai-services-chat.ts";
import { createDrizzleClient } from "../db/client.ts";
import { conversations, messages } from "../db/schema.ts";
import { type RateLimiter, sendTooManyRequests } from "../lib/rate-limit.ts";
import { CONVERSATION_TITLE_LENGTH } from "../services/sample-conversations.ts";

type Answer = components["schemas"]["Answer"];
type ConversationSummary = components["schemas"]["ConversationSummary"];
type Message = components["schemas"]["Message"];

/** Turns sent with a question (contract `AnswerRequest.history`, max 5). */
const HISTORY_TURNS = 5;
const ERROR_TEXT = "Có lỗi, vui lòng thử lại";

const questionSchema = z.object({ question: z.string().min(1).max(500) });
const uuidSchema = z.string().uuid();

interface ConversationDependencies {
  pool: Pool;
  chat: AiServicesChatClient;
  rateLimiter: RateLimiter;
}

function notFound(reply: FastifyReply, message = "Không tìm thấy cuộc trò chuyện này") {
  return reply.code(404).send({ code: "NOT_FOUND", message });
}

/** The `kind = error` answer shown when ai-services fails or takes longer than 30 s (F07). */
function errorAnswer(): Answer {
  return {
    answerId: randomUUID(),
    kind: "error",
    text: ERROR_TEXT,
    isEstimate: false,
    visual: null,
    anchor: null,
    trace: null,
    availableData: [],
    followups: [],
  };
}

function summary(row: { id: string; title: string | null; createdAt: Date }): ConversationSummary {
  return { id: row.id, title: row.title, createdAt: row.createdAt.toISOString() };
}

function message(row: { id: string; question: string; answer: unknown; createdAt: Date }): Message {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer as Answer,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Conversations and messages (F07, F08, F11); always scoped to the session's workspace. */
export async function registerConversationRoutes(
  app: FastifyInstance,
  dependencies: ConversationDependencies,
): Promise<void> {
  const database = createDrizzleClient(dependencies.pool);

  async function findConversation(id: string, workspaceId: string) {
    if (!uuidSchema.safeParse(id).success) return undefined;
    const [row] = await database
      .select({
        id: conversations.id,
        title: conversations.title,
        createdAt: conversations.createdAt,
      })
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId)))
      .limit(1);
    return row;
  }

  app.post("/api/v1/conversations", async (request, reply) => {
    const session = request.session;
    if (!session) return reply.code(401).send();
    const [row] = await database
      .insert(conversations)
      .values({ workspaceId: session.workspaceId })
      .returning({
        id: conversations.id,
        title: conversations.title,
        createdAt: conversations.createdAt,
      });
    if (!row) throw new Error("CONVERSATION_INSERT_FAILED");
    return reply.code(201).send(summary(row));
  });

  // Newest first; a conversation without any question is not listed (F11).
  app.get("/api/v1/conversations", async (request, reply) => {
    const session = request.session;
    if (!session) return reply.code(401).send();
    const rows = await database
      .select({
        id: conversations.id,
        title: conversations.title,
        createdAt: conversations.createdAt,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, session.workspaceId),
          exists(
            database
              .select({ id: messages.id })
              .from(messages)
              .where(eq(messages.conversationId, conversations.id)),
          ),
        ),
      )
      .orderBy(desc(conversations.createdAt));
    return reply.code(200).send(rows.map(summary));
  });

  app.get<{ Params: { conversationId: string } }>(
    "/api/v1/conversations/:conversationId",
    async (request, reply) => {
      const session = request.session;
      if (!session) return reply.code(401).send();
      const conversation = await findConversation(
        request.params.conversationId,
        session.workspaceId,
      );
      if (!conversation) return notFound(reply);
      const rows = await database
        .select({
          id: messages.id,
          question: messages.question,
          answer: messages.answer,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(eq(messages.conversationId, conversation.id))
        .orderBy(asc(messages.createdAt));
      return reply.code(200).send({ ...summary(conversation), messages: rows.map(message) });
    },
  );

  app.delete<{ Params: { conversationId: string } }>(
    "/api/v1/conversations/:conversationId",
    async (request, reply) => {
      const session = request.session;
      if (!session) return reply.code(401).send();
      const conversation = await findConversation(
        request.params.conversationId,
        session.workspaceId,
      );
      if (!conversation) return notFound(reply);
      await database.delete(conversations).where(eq(conversations.id, conversation.id));
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { conversationId: string } }>(
    "/api/v1/conversations/:conversationId/messages",
    async (request, reply) => {
      const session = request.session;
      if (!session) return reply.code(401).send();
      const body = questionSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({
          code: "VALIDATION_ERROR",
          message: "Câu hỏi phải có từ 1 đến 500 ký tự",
        });
      }
      const conversation = await findConversation(
        request.params.conversationId,
        session.workspaceId,
      );
      if (!conversation) return notFound(reply);

      // specs/domains.md §11: every valid question counts, whatever the answer kind.
      for (const rule of ["question_burst", "question_daily"] as const) {
        const decision = dependencies.rateLimiter.hit(rule, session.workspaceId);
        if (!decision.allowed) return sendTooManyRequests(request, reply, rule, decision);
      }

      // The last 5 answered turns, oldest first (ai-services reloads each turn's plan).
      const previous = await database
        .select({ question: messages.question, answerId: messages.answerId })
        .from(messages)
        .where(and(eq(messages.conversationId, conversation.id), isNotNull(messages.answerId)))
        .orderBy(desc(messages.createdAt))
        .limit(HISTORY_TURNS);
      const history = previous
        .reverse()
        .map((turn) => ({ question: turn.question, answerId: turn.answerId ?? "" }));

      const { question } = body.data;
      let answer: Answer;
      try {
        answer = await dependencies.chat.answer(session.workspaceId, {
          question,
          history,
          now: new Date().toISOString(),
        });
      } catch {
        request.log.error("Answer failed or timed out");
        answer = errorAnswer();
      }

      const [row] = await database
        .insert(messages)
        .values({
          conversationId: conversation.id,
          question,
          answer,
          // Error answers are not stored by ai-services, so they are not history turns.
          answerId: answer.kind === "error" ? null : answer.answerId,
        })
        .returning({
          id: messages.id,
          question: messages.question,
          answer: messages.answer,
          createdAt: messages.createdAt,
        });
      if (!row) throw new Error("MESSAGE_INSERT_FAILED");
      if (conversation.title === null) {
        await database
          .update(conversations)
          .set({ title: question.slice(0, CONVERSATION_TITLE_LENGTH) })
          .where(eq(conversations.id, conversation.id));
      }
      return reply.code(200).send(message(row));
    },
  );

  // "Xem dữ liệu gốc" (F08): messageId → Answer.answerId → internal source rows.
  app.get<{ Params: { messageId: string } }>(
    "/api/v1/messages/:messageId/source-rows",
    async (request, reply) => {
      const session = request.session;
      if (!session) return reply.code(401).send();
      if (!uuidSchema.safeParse(request.params.messageId).success) {
        return notFound(reply, "Không tìm thấy câu trả lời này");
      }
      const [row] = await database
        .select({ answerId: messages.answerId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(
          and(
            eq(messages.id, request.params.messageId),
            eq(conversations.workspaceId, session.workspaceId),
          ),
        )
        .limit(1);
      if (!row?.answerId) return notFound(reply, "Không tìm thấy câu trả lời này");
      try {
        const rows = await dependencies.chat.sourceRows(session.workspaceId, row.answerId);
        if (rows === null) return notFound(reply, "Không tìm thấy câu trả lời này");
        return reply.code(200).send(rows);
      } catch {
        request.log.error("Source rows are unavailable");
        return reply
          .code(500)
          .send({ code: "INTERNAL_ERROR", message: "Dịch vụ tạm thời chưa sẵn sàng" });
      }
    },
  );
}
