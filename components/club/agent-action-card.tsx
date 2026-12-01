"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeftRight, ArrowRight, ChevronDown } from "lucide-react";
import type { ActionProposal, ProposalCandidate, ProposalState } from "@/lib/chat";
import type { ChangedCell, NewSheet, SwapRequest } from "@/lib/types";
import { josa } from "@/lib/agent/tools/korean";
import { formatShortDate, mondayOf } from "@/lib/date";
import { cn } from "@/lib/utils";
import { runButtonClass, TEXT_BUTTON } from "./action-buttons";
import { NameChip } from "./name-chip";
import { RichText } from "./rich-text";

interface AgentActionCardProps {
  proposal: ActionProposal;
  state: ProposalState;
  /** 다른 요청을 처리하는 중이라 버튼을 잠깐 막을 때 */
  disabled?: boolean;
  /** 후보 중에서 고르기 모양이면 고른 이름이 함께 온다 */
  onConfirm: (choice?: string) => void;
  /** 단일 제안 모양의 "다른 사람 고르기" */
  onChooseAnother: () => void;
  /** 후보 중에서 고르기·알림만·교환 요청·시트 생성·동방 예약 모양의 "취소" */
  onCancel: () => void;
  /**
   * 교환 요청 카드를 보낸 뒤: 스냅샷 swaps 에서 찾은 그 요청 (상태는 만료 판정까지 한 값).
   * 아직 스냅샷에 없으면 null → '대기'로 본다
   */
  swapRequest?: SwapRequest | null;
}

/**
 * DESIGN.md 6장 AgentActionCard — 에이전트가 시트를 바꾸기 전에 사람이 확인하는 카드.
 * 요약 줄(과정 보기) → 질문 → 맥락 → 이름 칩 전 → 후 → (후보 목록 | 근거) → 버튼 줄.
 *
 * `proposal.candidates`가 있으면 "후보 중에서 고르기": 아무도 미리 선택하지 않고(추천 아님),
 * 대표가 한 줄을 고른 뒤에만 실행 버튼이 켜진다.
 */
export function AgentActionCard({
  proposal,
  state,
  disabled = false,
  onConfirm,
  onChooseAnother,
  onCancel,
  swapRequest = null,
}: AgentActionCardProps) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const stepsId = useId();
  const questionId = useId();
  const { action, candidates } = proposal;
  const picking = candidates !== undefined;
  // 교환 요청 (날짜목록, tasks.md 3.5): changedCells = 상대가 수락하면 바뀔 두 칸 미리보기
  const swap = !picking && action.type === "swap";
  // 시트 생성 (날짜목록형, tasks.md 3.6): action.newSheet = 만들 시트 미리보기
  const create = !picking && action.type === "createSheet" ? (action.newSheet ?? null) : null;
  // 동방 예약 (타임테이블, T8): changedCells = 예약할 30분 칸들
  const reserve = !picking && action.type === "reserve";
  // 칸은 안 바꾸고 알림만 보내는 카드 (배치 알림·신청 받기)
  const noticeOnly = !picking && !swap && !create && !reserve && action.changedCells.length === 0;
  // 취소 버튼을 쓰는 모양 (단일 제안 모양만 "다른 사람 고르기")
  const cancellable = picking || noticeOnly || swap || reserve || create !== null;
  const active = state === "pending" || state === "applying";
  const locked = disabled || state !== "pending";
  const canConfirm = !locked && (!picking || choice !== null);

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
        <h3
          id={questionId}
          className="text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink"
        >
          {proposal.question}
        </h3>
        <p className="mt-1 text-[15px] leading-[23px] text-ink-secondary">{proposal.context}</p>

        {picking ? (
          <>
            <PickChips before={action.changedCells[0]?.before ?? null} after={choice} />
            <CandidateList
              candidates={candidates}
              labelledBy={questionId}
              value={choice}
              onChange={setChoice}
              disabled={locked}
            />
          </>
        ) : swap ? (
          <SwapChips cells={action.changedCells} />
        ) : create ? (
          <SheetPreview sheet={create} />
        ) : reserve ? (
          <ReserveChips cells={action.changedCells} />
        ) : (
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
        )}

        {action.reason && (
          <p className="mt-4 text-[15px] leading-[23px] text-ink-secondary">
            <RichText text={action.reason} />
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {active ? (
            <>
              <button
                type="button"
                onClick={cancellable ? onCancel : onChooseAnother}
                disabled={locked}
                className={TEXT_BUTTON}
              >
                {cancellable ? "취소" : "다른 사람 고르기"}
              </button>
              <button
                type="button"
                onClick={() => onConfirm(picking ? (choice ?? undefined) : undefined)}
                disabled={!canConfirm}
                className={runButtonClass(
                  state === "applying" ? "busy" : canConfirm ? "ready" : "off",
                )}
              >
                {state === "applying"
                  ? "처리 중…"
                  : swap
                    ? "교환 요청 보내기"
                    : create
                      ? "시트 만들기"
                      : reserve
                      ? "예약하기"
                      : noticeOnly
                      ? "알림 보내기"
                      : "변경하고 알림 보내기"}
              </button>
            </>
          ) : (
            <p role="status" className="text-[13px] leading-[18px] text-ink-muted">
              {state === "applied"
                ? swap
                  ? swapProgressText(action.changedCells, swapRequest)
                  : create
                    ? "시트를 만들었어요."
                    : reserve
                    ? "예약했어요."
                    : noticeOnly
                    ? "알림을 보냈어요."
                    : "시트에 반영했어요."
                : state === "failed"
                  ? "실행하지 못했어요."
                  : swap
                    ? "요청하지 않기로 했어요."
                    : create
                      ? "만들지 않기로 했어요."
                      : reserve
                      ? "예약하지 않기로 했어요."
                      : cancellable
                      ? "바꾸지 않기로 했어요."
                      : "다른 사람을 고르기로 했어요."}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * 교환 요청 칩 줄: "요청자 날짜 ⇄ 상대 날짜". cells[0] = 요청자 날짜 칸, cells[1] = 상대 날짜 칸 (before = 지금 담당)
 * 아직 바뀌지 않았으므로 취소선·비취 없이 기본 칩.
 */
function SwapChips({ cells }: { cells: ChangedCell[] }) {
  const [mine, theirs] = cells;
  if (!mine?.before || !mine.date || !theirs?.before || !theirs.date) return null;
  const side = (name: string, date: string) => (
    <span className="inline-flex items-center gap-2">
      <NameChip name={name} />
      <span className="text-sm whitespace-nowrap text-ink-secondary">{formatShortDate(date)}</span>
    </span>
  );
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="sr-only">
        {mine.before} {formatShortDate(mine.date)}과 {theirs.before} {formatShortDate(theirs.date)}을 맞바꿈
      </span>
      <span aria-hidden className="contents">
        {side(mine.before, mine.date)}
        <ArrowLeftRight className="size-4 text-ink-muted" />
        {side(theirs.before, theirs.date)}
      </span>
    </div>
  );
}

/** "15:30" + 30분 → "16:00" (타임테이블 칸은 30분 단위) */
function addHalfHour(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + 30;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * 동방 예약 미리보기: 30분 칸마다 칩을 반복하지 않고 한 줄 — "목 15:00~16:00" + 예약자 칩(들어옴).
 * 끝 시각 = 마지막 칸 time + 30분.
 */
function ReserveChips({ cells }: { cells: ChangedCell[] }) {
  const first = cells[0];
  const last = cells[cells.length - 1];
  if (!first?.day || !first.time || !last?.time || !first.after) return null;
  const range = `${first.day} ${first.time}~${addHalfHour(last.time)}`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="sr-only">
        {range}에 {first.after} 예약
      </span>
      <span aria-hidden className="contents">
        <span className="text-sm whitespace-nowrap text-ink-secondary">{range}</span>
        <NameChip name={first.after} variant="in" />
      </span>
    </div>
  );
}

/**
 * 시트 생성 미리보기: 첫 두 주(월요일 시작)를 DateList 줄 모양("12/8 (화)" | 이름)으로, 나머지는 "+ N일 더".
 * 카드 안이라 주마다 카드를 만들지 않고 가로선으로만 나눈다.
 */
function SheetPreview({ sheet }: { sheet: NewSheet }) {
  const weeks: string[] = [];
  const shown = sheet.items.filter((item) => {
    const monday = mondayOf(item.date);
    if (!weeks.includes(monday)) weeks.push(monday);
    return weeks.indexOf(monday) < 2;
  });
  const rest = sheet.items.length - shown.length;
  return (
    <div className="mt-4">
      <ul aria-label={`${sheet.sheet.name} 미리보기`} className="divide-y divide-line border-y border-line">
        {shown.map((item) => (
          <li
            key={item.date}
            className="grid grid-cols-[112px_minmax(0,1fr)] text-[15px] leading-[23px] text-ink"
          >
            <span className="px-3 py-2 text-sm leading-[23px] whitespace-nowrap text-ink-secondary">
              {formatShortDate(item.date)}
            </span>
            <span className="overflow-hidden px-3 py-2 font-[650] whitespace-nowrap">{item.name}</span>
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="mt-2 px-3 text-sm leading-5 text-ink-muted">+ {rest}일 더</p>}
    </div>
  );
}

/** 교환 요청을 보낸 뒤 카드 맨 아래 글자. 상대가 답하면(스냅샷 swaps) 결과로 바뀐다 */
function swapProgressText(cells: ChangedCell[], request: SwapRequest | null): string {
  const to = request?.to ?? cells[1]?.before ?? "상대";
  switch (request?.status ?? "대기") {
    case "대기":
      return `${to}의 답을 기다리는 중`;
    case "완료":
      return `${josa(to, "이/가")} 수락해서 바뀌었어요.`;
    case "거절":
      return `${josa(to, "이/가")} 거절했어요.`;
    case "만료":
      return "답이 없어 만료됐어요.";
    case "취소":
      return "요청이 취소됐어요.";
  }
}

/** 빠지는 사람(취소선) → 고른 사람. 고르기 전에는 화살표 오른쪽에 "고르세요" */
function PickChips({ before, after }: { before: string | null; after: string | null }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="sr-only" aria-live="polite">
        {after
          ? `${before ?? "빈칸"}에서 ${after}(으)로`
          : `${before ?? "빈칸"} 대신 들어갈 사람을 고르세요`}
      </span>
      <span aria-hidden className="contents">
        {before && <NameChip name={before} variant="out" />}
        <ArrowRight className="size-4 text-ink-muted" />
        {after ? (
          <NameChip name={after} variant="in" />
        ) : (
          <span className="text-sm font-[650] whitespace-nowrap text-ink-muted">고르세요</span>
        )}
      </span>
    </div>
  );
}

/**
 * 후보 목록 — 가로선으로 나뉜 줄, 한 줄 = 이름 + 오른쪽 "N회". 줄 전체가 radio.
 * 고른 줄은 NameChip "들어옴"과 같은 비취 안쪽 테두리 + text-jade-800. 줄마다 색 바탕·카드 없음.
 * 키보드: Tab 으로 목록에 들어오고 ↑↓(←→)로 옮기며 고름, Space·Enter 로도 고름.
 */
function CandidateList({
  candidates,
  labelledBy,
  value,
  onChange,
  disabled,
}: {
  candidates: ProposalCandidate[];
  labelledBy: string;
  value: string | null;
  onChange: (name: string) => void;
  disabled: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = candidates.findIndex((c) => c.name === value);
  // 아무도 고르지 않았으면 첫 줄로 Tab 진입 (선택은 하지 않음)
  const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    const step = keys[e.key];
    if (step === undefined || disabled) return;
    e.preventDefault();
    const next = (i + step + candidates.length) % candidates.length;
    onChange(candidates[next].name);
    refs.current[next]?.focus();
  }

  if (candidates.length === 0) return null;

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-disabled={disabled || undefined}
      className="mt-4 divide-y divide-line border-y border-line"
    >
      {candidates.map((c, i) => {
        const selected = c.name === value;
        return (
          <button
            key={c.name}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === focusIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(c.name)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            className={cn(
              "group relative flex w-full items-center justify-between gap-4 px-3 py-2.5 text-left",
              selected ? "text-jade-800" : "text-ink",
              disabled && "cursor-default",
            )}
          >
            {/* hover 바탕·고른 줄 상자: 가로선은 줄 끝까지 두고, 상자만 좌우 4px 안쪽에 rounded-md */}
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-x-1 inset-y-0.5 rounded-md ring-inset",
                selected && "ring-[1.5px] ring-jade-600",
                !disabled && "group-hover:bg-hover",
              )}
            />
            <span className="relative text-[15px] leading-[23px] font-[650] whitespace-nowrap">
              {c.name}
            </span>
            <span
              className={cn(
                "relative text-sm whitespace-nowrap",
                selected ? "text-jade-800" : "text-ink-secondary",
              )}
            >
              {c.count}회
            </span>
          </button>
        );
      })}
    </div>
  );
}
