"use client";

import { useState } from "react";
import type { DateString, Notification, SwapRequest, SwapStatus } from "@/lib/types";
import { formatShortDate } from "@/lib/date";
import { findSwap, type SwapAnswer } from "@/lib/swaps";
import { cn } from "@/lib/utils";
import { runButtonClass, TEXT_BUTTON } from "./action-buttons";

interface InboxPanelProps {
  /** 로그인한 사람에게 온 알림만 (거르는 건 부모가 함) */
  notifications: Notification[];
  /**
   * 굵게 보여 줄 알림 = 이번에 알림함을 열 때 읽지 않았던 것.
   * 열자마자 읽음으로 바뀌므로 `read` 대신 이 목록으로 표시한다.
   */
  unreadIds: ReadonlySet<string>;
  /** 스냅샷의 교환 요청 (만료 판정까지 한 값) — 요청id 가 달린 알림의 버튼·결과 글자 */
  swaps: SwapRequest[];
  /** 수락·거절 보내기. 실행하지 못하면 사유 문장, 되면 null */
  onAnswerSwap: (requestId: string, answer: SwapAnswer) => Promise<string | null>;
}

/** 이미 답이 난 교환 요청 알림의 글자 (색 배지·바탕 없이 muted 글자만) */
const SWAP_RESULT: Record<Exclude<SwapStatus, "대기">, string> = {
  완료: "수락함 · 바뀌었어요",
  거절: "거절함",
  만료: "만료됨",
  취소: "취소됨",
};

/**
 * 알림함 — DESIGN.md 6장 Category: 담당 날짜별 묶음, 항목엔 카테고리 태그 없음.
 * 같은 날 여러 역할(예: 아침묵상 + 찬양 싱어)은 알림 1건으로 묶여 오므로 날짜로 모은다.
 */
export function InboxPanel({ notifications, unreadIds, swaps, onAnswerSwap }: InboxPanelProps) {
  const groups = groupByDate(notifications);
  // 지금 보내는 중인 답 (한 번에 하나만)
  const [answering, setAnswering] = useState<{ id: string; answer: SwapAnswer } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function answer(requestId: string, value: SwapAnswer) {
    if (answering) return;
    setAnswering({ id: requestId, answer: value });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[requestId];
      return next;
    });
    const error = await onAnswerSwap(requestId, value);
    if (error) setErrors((prev) => ({ ...prev, [requestId]: error }));
    setAnswering(null);
  }

  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <h2 className="text-[17px] leading-6 font-bold text-ink">알림함</h2>

      {groups.length === 0 ? (
        <p className="mt-4 text-[15px] leading-[23px] text-ink-secondary">
          아직 받은 알림이 없어요.
        </p>
      ) : (
        <div className="mt-5 space-y-6">
          {groups.map(({ date, items }) => (
            <section key={date} aria-labelledby={`inbox-${date}`}>
              <h3
                id={`inbox-${date}`}
                className="pb-2 text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink-muted"
              >
                {formatShortDate(date)}
              </h3>
              <ul className="divide-y divide-line overflow-hidden rounded-lg bg-canvas shadow-card">
                {items.map((n) => {
                  const unread = unreadIds.has(n.id);
                  const request = findSwap(swaps, n.requestId);
                  return (
                    <li key={n.id} className="px-5 py-3.5">
                      <div className="flex items-start justify-between gap-4">
                        <p
                          className={cn(
                            "min-w-0 text-[15px] leading-[23px] text-ink",
                            unread ? "font-[650]" : "font-[450]",
                          )}
                        >
                          {unread && <span className="sr-only">새 알림: </span>}
                          {n.content}
                        </p>
                        <time
                          dateTime={n.createdAt}
                          className="shrink-0 pt-0.5 text-[13px] leading-[18px] whitespace-nowrap text-ink-muted"
                        >
                          {formatSentAt(n.createdAt)}
                        </time>
                      </div>
                      {request && (
                        <SwapAnswerRow
                          request={request}
                          answering={answering?.id === request.id ? answering.answer : null}
                          locked={answering !== null}
                          error={errors[request.id] ?? null}
                          onAnswer={(value) => void answer(request.id, value)}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 교환 요청 알림 아래 줄 (DESIGN.md 6장 알림함 교환 요청).
 * '대기'면 "거절"(텍스트 버튼) + "수락하고 바꾸기"(비취), 아니면 결과 글자만.
 */
function SwapAnswerRow({
  request,
  answering,
  locked,
  error,
  onAnswer,
}: {
  request: SwapRequest;
  /** 이 요청에 보내는 중인 답 */
  answering: SwapAnswer | null;
  /** 아무 요청이든 보내는 중이면 다른 버튼은 막음 */
  locked: boolean;
  error: string | null;
  onAnswer: (answer: SwapAnswer) => void;
}) {
  if (request.status !== "대기") {
    return (
      <p role="status" className="mt-2 text-right text-[13px] leading-[18px] text-ink-muted">
        {SWAP_RESULT[request.status]}
      </p>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onAnswer("reject")}
          disabled={locked}
          className={TEXT_BUTTON}
        >
          {answering === "reject" ? "처리 중…" : "거절"}
        </button>
        <button
          type="button"
          onClick={() => onAnswer("accept")}
          disabled={locked}
          className={runButtonClass(
            answering === "accept" ? "busy" : locked ? "off" : "ready",
          )}
        >
          {answering === "accept" ? "처리 중…" : "수락하고 바꾸기"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-right text-[13px] leading-[18px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** 담당 날짜가 가까운 미래·최근 순으로 보이도록 날짜 내림차순, 묶음 안은 최근에 보낸 순 */
function groupByDate(notifications: Notification[]) {
  const map = new Map<DateString, Notification[]>();
  for (const n of notifications) {
    const list = map.get(n.date) ?? [];
    list.push(n);
    map.set(n.date, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({
      date,
      // createdAt 은 "+09:00" / "Z" 가 섞일 수 있어 문자열이 아니라 시각으로 비교
      items: items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    }));
}

/** ISO → "12/5 20:00" */
function formatSentAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
