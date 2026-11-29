"use client";

import { useId, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import type { ActionProposal, ProposalState } from "@/lib/chat";
import { cn } from "@/lib/utils";
import { NameChip } from "./name-chip";
import { RichText } from "./rich-text";

interface AgentActionCardProps {
  proposal: ActionProposal;
  state: ProposalState;
  /** 다른 요청을 처리하는 중이라 버튼을 잠깐 막을 때 */
  disabled?: boolean;
  onConfirm: () => void;
  onChooseAnother: () => void;
}

/**
 * DESIGN.md 6장 AgentActionCard — 에이전트가 시트를 바꾸기 전에 사람이 확인하는 카드.
 * 요약 줄(과정 보기) → 질문 → 맥락 → 이름 칩 전 → 후 → 근거 → 버튼 줄.
 */
export function AgentActionCard({
  proposal,
  state,
  disabled = false,
  onConfirm,
  onChooseAnother,
}: AgentActionCardProps) {
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  const { action } = proposal;

  return (
    <article
      aria-label={action.summary}
      className="overflow-hidden rounded-lg bg-canvas shadow-card"
    >
      <div className="bg-surface-muted px-5 py-2.5 text-[13px] leading-[18px] text-ink-secondary">
        <div className="flex items-center justify-between gap-3">
          <p>
            <RichText text={proposal.overview} />
          </p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={stepsId}
            onClick={() => setOpen((v) => !v)}
            className="-mr-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 font-[650] whitespace-nowrap hover:bg-hover"
          >
            과정 보기
            <ChevronDown
              className={cn("size-4 text-ink-muted transition-transform", open && "rotate-180")}
              aria-hidden
            />
          </button>
        </div>
        <ol
          id={stepsId}
          hidden={!open}
          className="mt-2 list-decimal space-y-1 pl-4 marker:text-ink-muted"
        >
          {proposal.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>

      <div className="px-5 pt-4 pb-5">
        <h3 className="text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink">
          {proposal.question}
        </h3>
        <p className="mt-1 text-[15px] leading-[23px] text-ink-secondary">{proposal.context}</p>

        <ul className="mt-4 space-y-2">
          {action.changedCells.map((cell, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <span className="sr-only">
                {cell.before ?? "빈칸"}에서 {cell.after ?? "빈칸"}(으)로
              </span>
              <span aria-hidden className="contents">
                {cell.before && <NameChip name={cell.before} variant="out" />}
                {cell.before && cell.after && <ArrowRight className="size-4 text-ink-muted" />}
                {cell.after && <NameChip name={cell.after} variant="in" />}
              </span>
            </li>
          ))}
        </ul>

        {action.reason && (
          <p className="mt-4 text-[15px] leading-[23px] text-ink-secondary">
            <RichText text={action.reason} />
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {state === "pending" || state === "applying" ? (
            <>
              <button
                type="button"
                onClick={onChooseAnother}
                disabled={disabled || state === "applying"}
                className="h-[38px] rounded-md px-3 text-sm font-[650] whitespace-nowrap text-ink-secondary hover:bg-hover disabled:pointer-events-none disabled:text-ink-muted"
              >
                다른 사람 고르기
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={disabled || state === "applying"}
                className="h-[38px] rounded-md bg-jade-600 px-4 text-sm font-[650] whitespace-nowrap text-on-primary shadow-press hover:bg-jade-800 disabled:pointer-events-none disabled:bg-jade-400"
              >
                {state === "applying" ? "변경하는 중이에요" : "변경하고 알림 보내기"}
              </button>
            </>
          ) : (
            <p role="status" className="text-[13px] leading-[18px] text-ink-muted">
              {state === "applied" ? "시트에 반영했어요." : "다른 사람을 고르기로 했어요."}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
