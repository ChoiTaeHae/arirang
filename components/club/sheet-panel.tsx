"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import type { Category, ChangedCell, ClubSnapshot, DutyBoard, Member, RoomWeek } from "@/lib/types";
import { isDutyCell } from "@/lib/changed-cells";
import { isRoomCategory, linkedSheetsOf, sheetTone } from "@/lib/linked-sheets";
import {
  formatMonthDay,
  formatShortDate,
  isSameWeek,
  mondayOf,
  referenceDate,
  weekdayOf,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  DutyTable,
  type CellChangePhase,
  type DutyTableCell,
  type DutyTableColumn,
  type DutyTableRow,
} from "./duty-table";
import { DateList, type DateListItem } from "./date-list";
import { SCROLL_PANEL_ATTR, scrollWithinPanel } from "./scroll-panel";

/**
 * 패널 탭 = 연결된 시트 순서 (boards 다음 room). 탭 이름은 시트 짧은 이름(`관련`).
 * 시트를 하나 더 연결하거나 이름을 바꿔도 코드 수정 없이 탭이 따라 바뀐다.
 */
export function panelTabs(snapshot: ClubSnapshot): Category[] {
  return linkedSheetsOf(snapshot).map((s) => s.category);
}

/** 고른 탭이 없어졌으면(시트 이름 변경·연결 해제) 첫 탭으로 */
export function resolveTab(snapshot: ClubSnapshot, tab: Category | null): Category | null {
  const tabs = panelTabs(snapshot);
  return tab !== null && tabs.includes(tab) ? tab : (tabs[0] ?? null);
}

interface SheetPanelProps {
  snapshot: ClubSnapshot;
  /** resolveTab 으로 고른 탭. 연결된 시트가 하나도 없으면 null */
  activeTab: Category | null;
  onTabChange: (tab: Category) => void;
  /** 에이전트가 방금 바꾼 칸과 강조 단계 (시간 진행은 부모가 관리) */
  highlight?: CellHighlight | null;
}

/** 바뀐 칸 강조 한 번. id 가 바뀔 때마다 그 칸이 보이게 스크롤한다 */
export interface CellHighlight {
  id: number;
  cells: ChangedCell[];
  phase: CellChangePhase;
}

export function SheetPanel({
  snapshot,
  activeTab,
  onTabChange,
  highlight = null,
}: SheetPanelProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabListRef = useRef<HTMLDivElement>(null);
  const tabPanelRef = useRef<HTMLDivElement>(null);
  const today = referenceDate(snapshot.settings.demoDate);
  // 렌더마다 스냅샷에서 다시 계산 → 시트를 새로 만들거나 연결을 바꾸면 다음 스냅샷에서 탭이 바로 바뀜
  const tabs = panelTabs(snapshot);
  const activeIndex = activeTab === null ? -1 : tabs.indexOf(activeTab);

  // 탭이 넘쳐 가로로 스크롤될 때, 선택된 탭이 보이게 탭 줄만 가로로 옮긴다 (scrollIntoView 는 바깥까지 움직임)
  useEffect(() => {
    const list = tabListRef.current;
    const tab = activeIndex < 0 ? null : tabRefs.current[activeIndex];
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    const PAD = 32; // px-8
    const left = tab.offsetLeft - PAD;
    const right = tab.offsetLeft + tab.offsetWidth + PAD;
    if (left < list.scrollLeft) list.scrollTo({ left });
    else if (right > list.scrollLeft + list.clientWidth) list.scrollTo({ left: right - list.clientWidth });
  }, [activeIndex, tabs.length]);

  // 새 강조가 시작되면 (부모가 탭을 바꾼 뒤) 바뀐 칸이 보이게 스크롤
  const highlightId = highlight?.id;
  useEffect(() => {
    if (highlightId === undefined) return;
    const el = tabPanelRef.current?.querySelector("[data-changed]");
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // scrollIntoView 대신 시트 패널 상자만 (바깥 화면이 밀려 올라가지 않게)
    scrollWithinPanel(el, { block: "nearest", margin: 24, smooth: !reduce });
  }, [highlightId]);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    if (tabs.length === 0) return;
    const current = activeTab === null ? 0 : tabs.indexOf(activeTab);
    const step = e.key === "ArrowRight" ? 1 : -1;
    const next = (current + step + tabs.length) % tabs.length;
    onTabChange(tabs[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <section aria-label="연결된 시트" className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/*
        탭이 넘치면 한 줄 가로 스크롤(스크롤바 숨김). 아래 선은 border 대신 안쪽 그림자로 그려서
        스크롤 상자 안에서도 선택 탭 밑줄(border-b-2)이 그 선 위에 겹친다.
      */}
      <div
        ref={tabListRef}
        role="tablist"
        aria-label="시트 종류"
        onKeyDown={handleKeyDown}
        className="relative flex shrink-0 flex-nowrap gap-6 overflow-x-auto overflow-y-hidden px-8 shadow-[inset_0_-1px_0_var(--color-line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab, i) => {
          const selected = tab === activeTab;
          // 선택된 탭 = 그 시트 순서 색 글자 + 2px 밑줄 (DESIGN.md 2장). 바탕은 칠하지 않음
          const tone = sheetTone(snapshot, tab);
          return (
            <button
              key={tab}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`sheet-tab-${i}`}
              aria-selected={selected}
              aria-controls="sheet-tabpanel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onTabChange(tab)}
              className={cn(
                "shrink-0 border-b-2 py-3 text-[15px] whitespace-nowrap",
                selected
                  ? cn("font-[650]", tone.text, tone.underline)
                  : "border-transparent font-[450] text-ink-secondary hover:text-ink",
              )}
            >
              {tab}
            </button>
          );
        })}
      </div>

      <div
        ref={tabPanelRef}
        role="tabpanel"
        id="sheet-tabpanel"
        {...{ [SCROLL_PANEL_ATTR]: "" }}
        aria-labelledby={activeIndex < 0 ? undefined : `sheet-tab-${activeIndex}`}
        className="relative min-h-0 flex-1 overflow-y-auto px-8 py-6"
      >
        {activeTab === null ? (
          <EmptyNote>아직 연결된 시트가 없어요.</EmptyNote>
        ) : (
          <PanelBody snapshot={snapshot} tab={activeTab} today={today} highlight={highlight} />
        )}
      </div>
    </section>
  );
}

function PanelBody({
  snapshot,
  tab,
  today,
  highlight,
}: {
  snapshot: ClubSnapshot;
  tab: Category;
  today: string;
  highlight: CellHighlight | null;
}) {
  if (snapshot.room && isRoomCategory(snapshot, tab)) {
    return (
      <RoomView
        room={snapshot.room}
        members={snapshot.members}
        today={today}
        highlight={highlight}
      />
    );
  }

  const board = snapshot.boards.find((b) => b.sheet.category === tab);
  if (!board) return <EmptyNote>{tab} 시트가 아직 연결되지 않았어요.</EmptyNote>;
  return <BoardView board={board} today={today} highlight={highlight} />;
}

function BoardView({
  board,
  today,
  highlight,
}: {
  board: DutyBoard;
  today: string;
  highlight: CellHighlight | null;
}) {
  if (board.sheet.kind === "날짜목록") {
    return <DateListView board={board} today={today} highlight={highlight} />;
  }

  const columns: DutyTableColumn[] = board.dates.map((date) => ({
    key: date,
    label: formatShortDate(date),
    current: isSameWeek(date, today),
  }));

  const rows: DutyTableRow[] = board.slots.map((slot) => ({
    key: `${slot.role}-${slot.seq ?? 0}`,
    label: slot.seq === null ? slot.role : `${slot.role} ${slot.seq}`,
    cells: board.dates.map((date, i) => {
      const hit = highlight?.cells.find((c) => isDutyCell(c, board.sheet.category, date, slot));
      return {
        value: slot.assignees[i] ?? null,
        change: hit && highlight ? { phase: highlight.phase, before: hit.before } : undefined,
      };
    }),
  }));

  return (
    <>
      <PanelHeading title={board.sheet.name} />
      <DutyTable
        caption={`${board.sheet.name} 배치표`}
        cornerLabel="역할"
        columns={columns}
        rows={rows}
      />
    </>
  );
}

/** 날짜목록형: 자리 하나("담당")를 날짜별 세로 목록으로 (tasks.md 3.1) */
function DateListView({
  board,
  today,
  highlight,
}: {
  board: DutyBoard;
  today: string;
  highlight: CellHighlight | null;
}) {
  const slot = board.slots[0];
  const items: DateListItem[] = board.dates.map((date, i) => {
    const hit = slot && highlight?.cells.find((c) => isDutyCell(c, board.sheet.category, date, slot));
    return {
      date,
      name: slot?.assignees[i] ?? null,
      change: hit && highlight ? { phase: highlight.phase, before: hit.before } : undefined,
    };
  });

  return (
    <>
      <PanelHeading title={board.sheet.name} />
      <DateList
        caption={`${board.sheet.name} 날짜 목록`}
        items={items}
        today={today}
        highlighting={highlight !== null}
      />
    </>
  );
}

function RoomView({
  room,
  members,
  today,
  highlight,
}: {
  room: RoomWeek;
  members: Member[];
  today: string;
  highlight: CellHighlight | null;
}) {
  const todayWeekday = weekdayOf(today);
  const memberNames = new Set(members.map((m) => m.name));

  // 타임테이블 현재 탭 = 기준일이 속한 주 (설정 `현재주차`). 요일 머리글 날짜는 그 주 월요일부터 계산
  const columns: DutyTableColumn[] = room.days.map((day, d) => ({
    key: day,
    label: `${day} ${formatMonthDay(mondayOf(today, d))}`,
    current: day === todayWeekday,
  }));

  const grid = mergeRuns(room);
  // 부원 이름이 아닌 칸 = 행사명(예: 기도회). 같은 회색 블록, 글자만 보통 굵기·secondary
  for (const row of grid) {
    for (const cell of row) {
      if (cell.value && !cell.covered && !memberNames.has(cell.value)) cell.event = true;
    }
  }
  // 바뀐 칸이 합쳐진 블록 안에 있으면 블록(맨 위 칸)을 강조
  for (const c of highlight?.cells ?? []) {
    if (!highlight || c.category !== room.sheet.category || !c.day || !c.time) continue;
    let t = room.times.indexOf(c.time);
    const d = room.days.indexOf(c.day);
    if (t < 0 || d < 0) continue;
    while (t > 0 && grid[t][d].covered) t--;
    if (grid[t][d].change) continue; // 같은 블록 안 여러 칸이 바뀌어도 한 번만
    grid[t][d] = { ...grid[t][d], change: { phase: highlight.phase, before: c.before } };
  }

  const rows: DutyTableRow[] = room.times.map((time, t) => ({
    key: time,
    label: time,
    cells: room.days.map((_, d) => grid[t][d]),
  }));

  return (
    <>
      <PanelHeading title={room.sheet.name} meta={room.label} />
      <DutyTable
        caption={`${room.sheet.name} ${room.label}`}
        cornerLabel="시간"
        columns={columns}
        rows={rows}
        emptyLabel=""
        dense
        blocks
        fixedLayout
      />
    </>
  );
}

/** 같은 요일에 같은 사람이 연속으로 적힌 칸을 하나로 합침 → grid[time][day] */
function mergeRuns(room: RoomWeek): DutyTableCell[][] {
  const grid: DutyTableCell[][] = room.times.map((_, t) =>
    room.days.map((_, d) => ({ value: room.cells[t]?.[d] ?? null })),
  );

  room.days.forEach((_, d) => {
    let t = 0;
    while (t < room.times.length) {
      const name = grid[t][d].value;
      let end = t + 1;
      if (name) {
        while (end < room.times.length && grid[end][d].value === name) {
          grid[end][d] = { value: name, covered: true };
          end++;
        }
        const span = end - t;
        grid[t][d] = {
          value: name,
          rowSpan: span,
          // 끝나는 시간만 "~13:00". 30분짜리(한 칸)는 이름만
          detail: span > 1 ? `~${addMinutes(room.times[end - 1], 30)}` : undefined,
        };
      }
      t = end;
    }
  });

  return grid;
}

/** "12:30" + 30 → "13:00" */
function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function PanelHeading({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline gap-x-2">
      <h2 className="text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink">{title}</h2>
      {meta && (
        <span className="text-[13px] leading-[18px] whitespace-nowrap text-ink-muted">{meta}</span>
      )}
    </div>
  );
}

function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="text-[15px] leading-[23px] text-ink-secondary">{children}</p>;
}
