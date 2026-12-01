"use client";

import { LightbulbIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { BarList } from "@/components/charts/bar-list-card";
import { CountUp } from "@/components/motion/count-up";
import { LogoMark } from "@/components/shell/logo";
import { TAGLINE } from "@/components/shell/tagline";
import { AnswerCard, AnswerLoading } from "@/components/ui/answer-card";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";
import { Eyebrow } from "@/components/ui/eyebrow";
import { cn } from "@/lib/utils";

import { HangingBag } from "@/components/illustrations/hanging-bag";
import { ReceiptPrint } from "@/components/illustrations/receipt-print";

/** The sample question and answer of DESIGN.md → Screens 1, and Screens 2's top recommendation. */
const QUESTION = "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?";

/** typing → thinking → answer → recommendation → fade out, then again. */
type Phase = "typing" | "thinking" | "answer" | "recommendation" | "reset";

const TYPE_MS = 45;
const HOLD_MS: Record<Exclude<Phase, "typing">, number> = {
  thinking: 1400,
  answer: 1800,
  recommendation: 4200,
  reset: 600,
};
const NEXT: Record<Exclude<Phase, "typing">, Phase> = {
  thinking: "answer",
  answer: "recommendation",
  recommendation: "reset",
  reset: "typing",
};

/** Visible from `phase` on, until the loop resets. */
const ORDER: readonly Phase[] = ["typing", "thinking", "answer", "recommendation"];
function reached(phase: Phase, step: Phase): boolean {
  return phase !== "reset" && ORDER.indexOf(phase) >= ORDER.indexOf(step);
}

/** Toggles a slot in place (transform/opacity only), so nothing below it moves. */
function slot(shown: boolean): string {
  return cn(
    "transition-[opacity,translate] duration-500 ease-(--ease-board) motion-reduce:transition-none",
    shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
  );
}

/**
 * Brand panel beside Đăng nhập / Đăng ký (decorative): the shop's shutter board with the
 * hanging bag, and a looping demo of the "Hỏi đáp" screen — the question types itself, the
 * answer arrives with its bars and amounts, then the top recommendation slides in. Every slot
 * keeps its space, so the loop never shifts the layout. Reduced motion: the finished scene.
 */
export function AuthShowcase({ className }: { className?: string }) {
  const reduced = useReducedMotion() === true;
  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    if (reduced) return;
    if (phase === "typing") {
      // Typing always starts from an empty bubble.
      let count = 0;
      const timer = window.setInterval(() => {
        count += 1;
        setTyped(count);
        if (count >= QUESTION.length) {
          window.clearInterval(timer);
          setPhase("thinking");
        }
      }, TYPE_MS);
      return () => window.clearInterval(timer);
    }
    const timer = window.setTimeout(() => {
      if (phase === "reset") {
        setTyped(0);
        setCycle((count) => count + 1);
      }
      setPhase(NEXT[phase]);
    }, HOLD_MS[phase]);
    return () => window.clearTimeout(timer);
  }, [phase, reduced]);

  const shown: Phase = reduced ? "recommendation" : phase;
  const typedText = reduced ? QUESTION : QUESTION.slice(0, typed);

  return (
    <aside
      aria-hidden="true"
      className={cn(
        "shutter-slats sticky top-0 flex h-screen flex-col justify-center gap-xl overflow-hidden border-l border-outline bg-background p-xl xl:px-xxl",
        className,
      )}
    >
      <HangingBag files className="pointer-events-none absolute top-0 right-lg w-28" />

      <div className="relative mx-auto flex w-full max-w-[560px] flex-col gap-xl">
        <div className="flex flex-col gap-sm">
          <Eyebrow>Shop mẫu · Hỏi đáp</Eyebrow>
          <p className="text-headline-md">{TAGLINE}</p>
        </div>

        {/* The looping "Hỏi đáp" demo; a receipt prints out from under its bottom edge. */}
        <div className="relative mb-28">
          <ReceiptPrint className="pointer-events-none absolute top-full right-lg -mt-1.5 w-20" />
          <div className="relative flex w-full flex-col rounded-lg border border-outline-strong bg-surface shadow-overlay">
            <div className="flex items-center justify-between gap-md border-b border-outline px-lg py-sm">
              <span className="flex items-center gap-sm text-title-md">
                <LogoMark className="size-5" />
                Hỏi đáp
              </span>
              <span className="text-label-md text-on-surface-muted">Shop mẫu</span>
            </div>
            <div
              className={cn(
                "flex flex-col gap-md bg-background p-lg transition-opacity duration-500",
                shown === "reset" && !reduced && "opacity-0",
              )}
            >
              {/* The question types itself; the full text underneath reserves its size. */}
              <ChatUserBubble className={slot(shown !== "reset" && (typed > 0 || reduced))}>
                <span className="grid">
                  <span className="invisible [grid-area:1/1]">{QUESTION}</span>
                  <span className="[grid-area:1/1]">
                    {typedText}
                    {shown === "typing" ? (
                      <span className="ml-0.5 inline-block h-[1em] w-px translate-y-0.5 animate-pulse bg-current" />
                    ) : null}
                  </span>
                </span>
              </ChatUserBubble>

              {/* "Đang phân tích…" and the answer share one cell. */}
              <div className="grid">
                <div className={cn("[grid-area:1/1]", slot(shown === "thinking"))}>
                  <AnswerLoading />
                </div>
                <div className={cn("[grid-area:1/1]", slot(reached(shown, "answer")))}>
                  {/* Always rendered so it holds its size; remounted when it shows, so the
                  amounts count up and the bars grow again on every loop. */}
                  <AnswerCard
                    key={`${cycle}-${reached(shown, "answer") ? "shown" : "hidden"}`}
                    meta="Dữ liệu đến 14/09/2026"
                    visual={
                      <div className="rounded-md border border-outline bg-background p-md">
                        <BarList
                          highlightIndex={1}
                          data={[
                            { label: "02/2026", value: 199_205_500 },
                            { label: "08/2026", value: 421_295_000 },
                          ]}
                        />
                      </div>
                    }
                  >
                    Doanh thu tháng 08/2026 là{" "}
                    <strong>
                      <CountUp value={421_295_000} format="money" />
                    </strong>
                    , cao hơn tháng 2/2026 là{" "}
                    <strong>
                      <CountUp value={222_089_500} format="money" delay={0.1} />
                    </strong>{" "}
                    (<strong>+111,5%</strong>).
                  </AnswerCard>
                </div>
              </div>

              {/* Screens 2 → "Đề xuất nổi bật", first item. */}
              <div
                className={cn(
                  "relative flex items-start gap-sm overflow-hidden rounded-md border border-outline bg-surface py-sm pr-md pl-lg",
                  slot(reached(shown, "recommendation")),
                )}
              >
                <span className="absolute inset-y-0 left-0 w-1 bg-accent" />
                <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="flex flex-col gap-xs">
                  <span className="text-title-md">
                    Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9
                  </span>
                  <span className="text-label-md text-success">+44,4 triệu doanh thu dự kiến</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
