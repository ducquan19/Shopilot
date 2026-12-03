import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type { components } from "@shopilot/api-types";

import { conversations, messages } from "../db/schema.ts";

type SampleConversation = components["schemas"]["SampleConversation"];

/** Same as a conversation asked in the app: the title is the first question, cut to 80 chars. */
export const CONVERSATION_TITLE_LENGTH = 80;
/** Spacing of the stored times, so the history and each conversation keep the sample's order. */
const CONVERSATION_STEP_MS = 10 * 60 * 1000;
const MESSAGE_STEP_MS = 30 * 1000;

/**
 * Stores the pre-answered sample conversations in a new demo workspace (F02). The first one is
 * the newest, so it heads "Lịch sử". Times are explicit: inside one transaction `now()` is the
 * same for every row.
 */
export async function insertSampleConversations(
  database: Pick<NodePgDatabase, "insert">,
  workspaceId: string,
  samples: SampleConversation[],
  now: Date = new Date(),
): Promise<void> {
  for (const [index, sample] of samples.entries()) {
    const startedAt = now.getTime() - (index + 1) * CONVERSATION_STEP_MS;
    const [conversation] = await database
      .insert(conversations)
      .values({
        workspaceId,
        title: sample.title.slice(0, CONVERSATION_TITLE_LENGTH),
        createdAt: new Date(startedAt),
      })
      .returning({ id: conversations.id });
    if (!conversation) throw new Error("CONVERSATION_INSERT_FAILED");
    if (sample.messages.length === 0) continue;
    await database.insert(messages).values(
      sample.messages.map((turn, turnIndex) => ({
        conversationId: conversation.id,
        question: turn.question,
        answer: turn.answer,
        // Error answers are not stored by ai-services, so they are not history turns.
        answerId: turn.answer.kind === "error" ? null : turn.answer.answerId,
        createdAt: new Date(startedAt + turnIndex * MESSAGE_STEP_MS),
      })),
    );
  }
}
