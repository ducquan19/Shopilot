"use client";

import { PlusIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { AnswerLoading } from "@/components/ui/answer-card";
import { CalculationPanel } from "@/components/ui/calculation-panel";
import { Button } from "@/components/ui/button";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";

import { calculationDetails, dataUntil } from "../answer-format";
import type { Turn } from "../chat.types";
import { useAsk } from "../hooks/use-chat";
import { AnswerFailed, AnswerView } from "./answer-view";
import { ChatComposer } from "./chat-composer";
import { ChatEmpty } from "./chat-empty";
import { ConversationHistory } from "./conversation-history";
import { SourceRowsDialog } from "./source-rows-dialog";

let turnCounter = 0;

type ChatViewProps = {
  /** Reopened conversation (F11); null for a new one. */
  conversationId?: string | null;
  initialTurns?: Turn[];
};

/** Hỏi đáp (F07, F08, F11; DESIGN.md → Screens 3). */
export function ChatView({ conversationId = null, initialTurns = [] }: ChatViewProps) {
  const prefill = useSearchParams().get("q") ?? "";
  const router = useRouter();
  const [currentId, setCurrentId] = useState<string | null>(conversationId);
  const ask = useAsk(conversationId, (id) => {
    setCurrentId(id);
    // Give the new conversation its own URL without remounting the page.
    window.history.replaceState(null, "", `/chat/${id}`);
  });
  const [turns, setTurns] = useState<Turn[]>(initialTurns);
  const [calculationFor, setCalculationFor] = useState<string | null>(null);
  const [sourceRowsFor, setSourceRowsFor] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const pending = turns.some((turn) => turn.status === "pending");

  const startNew = () => {
    ask.startNew();
    setTurns([]);
    setCurrentId(null);
    setCalculationFor(null);
    window.history.replaceState(null, "", "/chat");
  };

  useEffect(() => {
    const end = endRef.current;
    if (end && typeof end.scrollIntoView === "function")
      end.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns]);

  const send = (question: string, replaceKey?: string) => {
    const key = replaceKey ?? `turn-${++turnCounter}`;
    setTurns((current) =>
      replaceKey
        ? current.map((turn) => (turn.key === key ? { key, question, status: "pending" } : turn))
        : [...current, { key, question, status: "pending" }],
    );
    ask.mutate(question, {
      onSuccess: (message) =>
        setTurns((current) =>
          current.map((turn) => (turn.key === key ? { ...turn, status: "done", message } : turn)),
        ),
      onError: () =>
        setTurns((current) =>
          current.map((turn) => (turn.key === key ? { ...turn, status: "failed" } : turn)),
        ),
    });
  };

  const selected = turns.find((turn) => turn.message?.id === calculationFor)?.message;
  const trace = selected?.answer.trace;
  const lastAnchor = [...turns].reverse().find((turn) => turn.message?.answer.anchor)?.message
    ?.answer.anchor;

  return (
    <PageContainer className="pb-0">
      <PageHeader
        title="Hỏi đáp"
        caption={dataUntil(lastAnchor)}
        actions={
          <>
            <ConversationHistory
              currentId={currentId}
              onCurrentDeleted={() => router.replace("/chat")}
            />
            {turns.length > 0 ? (
              <Button variant="secondary" onClick={startNew} disabled={pending}>
                <PlusIcon aria-hidden="true" />
                Cuộc trò chuyện mới
              </Button>
            ) : null}
          </>
        }
      />
      <div className="flex flex-1 items-start justify-center gap-lg">
        <div className="flex min-h-[calc(100vh-14rem)] w-full max-w-[760px] flex-1 flex-col">
          <section
            aria-label="Cuộc trò chuyện hỏi đáp"
            aria-live="polite"
            className="flex flex-1 flex-col gap-md pb-md"
          >
            {turns.length === 0 ? <ChatEmpty onAsk={(question) => send(question)} /> : null}
            {turns.map((turn) => (
              <div key={turn.key} className="flex flex-col gap-md">
                <ChatUserBubble>{turn.question}</ChatUserBubble>
                {turn.status === "pending" ? <AnswerLoading /> : null}
                {turn.status === "failed" ? (
                  <AnswerFailed onRetry={() => send(turn.question, turn.key)} />
                ) : null}
                {turn.status === "done" && turn.message ? (
                  <AnswerView
                    answer={turn.message.answer}
                    question={turn.question}
                    onFollowUp={(question) => send(question)}
                    calculationOpen={calculationFor === turn.message.id}
                    onShowCalculation={() => {
                      const id = turn.message?.id ?? null;
                      setCalculationFor((current) => (current === id ? null : id));
                    }}
                    onRetry={() => send(turn.question, turn.key)}
                  />
                ) : null}
              </div>
            ))}
            <div ref={endRef} />
          </section>
          <div className="sticky bottom-0 bg-background pt-sm pb-lg">
            <ChatComposer
              onSubmit={(question) => send(question)}
              disabled={pending}
              initialValue={prefill}
            />
          </div>
        </div>
        {selected && trace ? (
          <CalculationPanel
            className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto"
            {...calculationDetails(trace, selected.answer.anchor)}
            onShowRawData={() => setSourceRowsFor(selected.id)}
            onClose={() => setCalculationFor(null)}
          />
        ) : null}
      </div>
      <SourceRowsDialog messageId={sourceRowsFor} onClose={() => setSourceRowsFor(null)} />
    </PageContainer>
  );
}
