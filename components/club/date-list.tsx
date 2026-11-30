"use client";

import { useEffect, useRef } from "react";
import type { DateString } from "@/lib/types";
import { formatShortDate, mondayOf, weekLabel } from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  CHANGE_OFF,
  CHANGE_ON,
  CHANGE_RING,
  CellText,
  type DutyTableCellChange,
} from "./duty-table";

/**
 * DateList — 날짜목록형 시트(아침묵상)를 세로 목록으로. DESIGN.md 6장 「DateList」 기준.
 * 주(월요일 시작)마다 묶음, 묶음 제목 "12월 2주차". 줄 = "12/8 (화)" | 이름, 가로선만.
 * 이번 주 묶음만 text-ink + 이름 650. 바뀐 칸 표현은 DutyTable 과 같다.
 */

/** 이번 주 묶음 위에 남길 여백 (px) */
const SCROLL_MARGIN = 24;

export interface DateListItem {
  date: DateString;
  name: string | null;
  change?: DutyTableCellChange;
}

interface DateListProps {
  caption: string;
  items: DateListItem[];
  /** "이번 주" 기준일 */
  today: DateString;
  /** 바뀐 칸 강조 중이면 true — 그때는 바뀐 칸 쪽으로 스크롤하므로 이번 주로 스크롤하지 않음 */
  highlighting?: boolean;
  emptyLabel?: string;
}

export function DateList({
  caption,
  items,
  today,
  highlighting = false,
  emptyLabel = "미배치",
}: DateListProps) {
  const currentRef = useRef<HTMLElement>(null);
  const thisWeek = mondayOf(today);
  const groups = groupByWeek(items);

  // 탭을 열면 이번 주 묶음이 보이게 (처음 그릴 때 한 번)
  const highlightingRef = useRef(highlighting);
  useEffect(() => {
    const el = currentRef.current;
    if (highlightingRef.current || !el) return;
    // scrollIntoView 는 바깥 페이지까지 움직이므로, 가장 가까운 스크롤 영역(시트 패널)만 옮긴다
    const scroller = scrollParent(el);
    if (!scroller) return;
    const offset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += offset - SCROLL_MARGIN;
  }, []);

  return (
    <div aria-label={caption} role="group" className="space-y-6">
      {groups.map(({ monday, items: rows }) => {
        const current = monday === thisWeek;
        const headingId = `date-list-${monday}`;
        return (
          <section
            key={monday}
            ref={current ? currentRef : undefined}
            aria-labelledby={headingId}
          >
            <h3
              id={headingId}
              className="pb-2 text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink-muted"
            >
              {weekLabel(monday)}
              {current && <span className="sr-only"> (이번 주)</span>}
            </h3>
            <ul className="divide-y divide-line overflow-hidden rounded-lg bg-canvas shadow-card">
              {rows.map((item) => (
                <li
                  key={item.date}
                  className={cn(
                    "grid grid-cols-[112px_minmax(0,1fr)] text-[15px] leading-[23px]",
                    current ? "text-ink" : "text-ink-secondary",
                  )}
                >
                  <span className="px-4 py-2.5 text-sm leading-[23px] whitespace-nowrap">
                    {formatShortDate(item.date)}
                  </span>
                  <span
                    data-changed={item.change ? "" : undefined}
                    className={cn(
                      "overflow-hidden px-4 py-2.5 whitespace-nowrap",
                      CHANGE_RING,
                      !item.name
                        ? "font-[450] text-ink-muted"
                        : current
                          ? "font-[650]"
                          : "font-[450]",
                      item.change?.phase === "on" ? CHANGE_ON : CHANGE_OFF,
                    )}
                  >
                    <CellText
                      text={item.name ?? emptyLabel}
                      change={item.change}
                      emptyLabel={emptyLabel}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** 월요일 기준으로 묶음, 날짜 오름차순 */
function groupByWeek(items: DateListItem[]) {
  const map = new Map<DateString, DateListItem[]>();
  for (const item of [...items].sort((a, b) => a.date.localeCompare(b.date))) {
    const monday = mondayOf(item.date);
    const list = map.get(monday) ?? [];
    list.push(item);
    map.set(monday, list);
  }
  return [...map.entries()].map(([monday, list]) => ({ monday, items: list }));
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
