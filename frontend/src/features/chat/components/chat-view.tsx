"use client";

import { PlusIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { AnswerLoading } from "@/components/ui/answer-card";
import { CalculationPanel } from "@/components/ui/calculation-panel";
import { Button } from "@/components/ui/button";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";
import { userMessage } from "@/lib/api-errors";
import { EASE_BOARD, PANEL_DURATION } from "@/lib/motion";
import { useIsBelowLaptop } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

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
  // Turns of a reopened conversation appear as they are; only new ones animate in.
  const [initialKeys] = useState(() => new Set(initialTurns.map((turn) => turn.key)));
  const reduced = useReducedMotion();
  const sheet = useIsBelowLaptop();
  const layoutTransition = reduced
    ? { duration: 0 }
    : { duration: PANEL_DURATION, ease: EASE_BOARD };
  const [calculationFor, setCalculationFor] = useState<string | null>(null);
  const [sourceRowsFor, setSourceRowsFor] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const composerEndRef = useRef<HTMLDivElement>(null);
  const [composerStuck, setComposerStuck] = useState(false);

  const pending = turns.some((turn) => turn.status === "pending");

  const startNew = () => {
    ask.startNew();
    setTurns([]);
    setCurrentId(null);
    setCalculationFor(null);
    window.history.replaceState(null, "", "/chat");
  };

  // The composer is stuck to the viewport bottom (conversation scrolling under it) while the
  // end of the chat column is below the viewport; then it shows a hairline on top.
  useEffect(() => {
    const marker = composerEndRef.current;
    if (!marker || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      const belowViewport = entry.boundingClientRect.top >= (entry.rootBounds?.bottom ?? 0);
      setComposerStuck(!entry.isIntersecting && belowViewport);
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);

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
      onError: (error) =>
        setTurns((current) =>
          current.map((turn) =>
            turn.key === key
              ? { ...turn, status: "failed", errorMessage: userMessage(error) }
              : turn,
          ),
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
        {/* Glides left when "Cách tính" opens, instead of jumping (DESIGN.md → Shapes & Motion). */}
        <motion.div
          layout="position"
          transition={layoutTransition}
          className="flex min-h-[calc(100vh-14rem)] w-full max-w-[760px] flex-1 flex-col"
        >
          <section
            aria-label="Cuộc trò chuyện hỏi đáp"
            aria-live="polite"
            className="flex flex-1 flex-col gap-md pb-md"
          >
            {turns.length === 0 ? <ChatEmpty onAsk={(question) => send(question)} /> : null}
            {turns.map((turn) => {
              const fresh = !initialKeys.has(turn.key);
              return (
                <div key={turn.key} className="flex flex-col gap-md">
                  <ChatUserBubble className={fresh ? "message-in" : undefined}>
                    {turn.question}
                  </ChatUserBubble>
                  {turn.status === "pending" ? (
                    <AnswerLoading className={fresh ? "enter-up" : undefined} />
                  ) : null}
                  {turn.status === "failed" ? (
                    <div className={fresh ? "answer-enter" : undefined}>
                      <AnswerFailed
                        message={turn.errorMessage}
                        onRetry={() => send(turn.question, turn.key)}
                      />
                    </div>
                  ) : null}
                  {turn.status === "done" && turn.message ? (
                    <div className={fresh ? "answer-enter" : undefined}>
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
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div ref={endRef} />
          </section>
          <div
            data-stuck={composerStuck ? "" : undefined}
            className={cn(
              // Under 640px it pins just above the fixed bottom tab bar.
              "sticky bottom-0 border-t bg-background pt-sm pb-lg transition-colors max-sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-sm:pb-md",
              composerStuck ? "border-outline" : "border-transparent",
            )}
          >
            <ChatComposer
              onSubmit={(question) => send(question)}
              disabled={pending}
              initialValue={prefill}
            />
          </div>
          <div ref={composerEndRef} aria-hidden="true" />
        </motion.div>
        {/* Under 1024px "Cách tính" is a sheet over the chat, on a scrim that closes it. */}
        <AnimatePresence initial={false}>
          {selected && trace ? (
            <motion.div
              key="calculation-scrim"
              aria-hidden="true"
              className="fixed inset-0 z-50 bg-scrim lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={layoutTransition}
              onClick={() => setCalculationFor(null)}
            />
          ) : null}
        </AnimatePresence>
        {/* "Cách tính" slides in from the right (from the bottom under 1024px) and out again. */}
        <AnimatePresence initial={false} mode="popLayout">
          {selected && trace ? (
            <motion.div
              key="calculation"
              className="sticky top-20 shrink-0 max-lg:fixed max-lg:inset-x-0 max-lg:top-auto max-lg:bottom-0 max-lg:z-50 max-lg:flex max-lg:justify-center"
              initial={sheet ? { opacity: 0, y: 48 } : { opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={sheet ? { opacity: 0, y: 48 } : { opacity: 0, x: 24 }}
              transition={layoutTransition}
            >
              <CalculationPanel
                className="max-h-[calc(100vh-6rem)] overflow-y-auto max-lg:max-h-[85vh] max-lg:max-w-[760px] max-lg:rounded-b-none max-lg:pb-[calc(var(--spacing-lg)+env(safe-area-inset-bottom))]"
                {...calculationDetails(trace, selected.answer.anchor)}
                onShowRawData={() => setSourceRowsFor(selected.id)}
                onClose={() => setCalculationFor(null)}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <SourceRowsDialog messageId={sourceRowsFor} onClose={() => setSourceRowsFor(null)} />
    </PageContainer>
  );
}
