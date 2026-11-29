"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentAction, Category } from "@/lib/types";
import { applyActions } from "@/lib/changed-cells";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { ChatPanel } from "./chat-panel";
import { PANEL_TABS, SheetPanel, type CellHighlight } from "./sheet-panel";
import { useClubSnapshot } from "./use-club-snapshot";

// TODO: 시연용 로그인(DemoSession, localStorage) 붙이면 그 계정으로 바꾸기
const FALLBACK_MEMBER_ID = "m01";

/** 이전 이름 취소선 0.4초 + 바뀌는 움직임 0.35초 (globals.css animate-cell-*) */
const SWAP_MS = 750;
/** DESIGN.md 2장: 방금 바뀐 칸은 3초 뒤 원래대로 */
const HIGHLIGHT_MS = 3000;

export function ClubScreen({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = use(params);
  const { snapshot: fetched, error } = useClubSnapshot(clubId);
  const [activeTab, setActiveTab] = useState<Category>(PANEL_TABS[0]);

  // 가짜 데이터에서는 시트가 실제로 안 바뀌므로, 실행한 변경을 polling 결과 위에 겹쳐 보여 준다
  const [appliedActions, setAppliedActions] = useState<AgentAction[]>([]);
  const snapshot = useMemo(
    () => (fetched ? applyActions(fetched, appliedActions) : null),
    [fetched, appliedActions],
  );

  // 바뀐 칸 강조: swap(이름 바뀜, 0.75초) → on(3초) → 끝(0.6초에 걸쳐 원래대로, CSS)
  const [highlight, setHighlight] = useState<CellHighlight | null>(null);
  const highlightTimers = useRef<number[]>([]);
  const clearHighlightTimers = useCallback(() => {
    highlightTimers.current.forEach((id) => window.clearTimeout(id));
    highlightTimers.current = [];
  }, []);
  useEffect(() => clearHighlightTimers, [clearHighlightTimers]);

  const handleActionApplied = useCallback(
    (action: AgentAction) => {
      setAppliedActions((prev) => [...prev, action]);
      const cells = action.changedCells;
      if (cells.length === 0) return;

      // 바뀐 시트 탭으로 전환 → SheetPanel 이 바뀐 칸으로 스크롤
      setActiveTab(cells[0].category);
      clearHighlightTimers();

      // 움직임 줄이기 설정이면 이름 바뀌는 애니메이션 없이 색 강조만
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const id = Date.now();
      const swapMs = reduce ? 0 : SWAP_MS;
      setHighlight({ id, cells, phase: reduce ? "on" : "swap" });
      if (!reduce) {
        highlightTimers.current.push(
          window.setTimeout(() => setHighlight({ id, cells, phase: "on" }), swapMs),
        );
      }
      highlightTimers.current.push(
        window.setTimeout(() => setHighlight(null), swapMs + HIGHLIGHT_MS),
      );
    },
    [clearHighlightTimers],
  );

  if (!snapshot) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <p className={error ? "text-[15px] text-danger" : "text-[15px] text-ink-secondary"}>
          {error ?? "시트를 불러오는 중이에요."}
        </p>
      </div>
    );
  }

  const me = snapshot.members.find((m) => m.id === FALLBACK_MEMBER_ID);
  const activeSheet =
    activeTab === "동방"
      ? snapshot.room?.sheet
      : snapshot.boards.find((b) => b.sheet.category === activeTab)?.sheet;

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar snapshot={snapshot} me={me} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          title={snapshot.settings.clubName}
          fetchedAt={snapshot.fetchedAt}
          sheetId={activeSheet?.sheetId || null}
        />

        {error && (
          <p role="status" className="bg-danger-bg px-8 py-2 text-[13px] leading-[18px] text-danger">
            최신 내용을 불러오지 못했어요. 마지막으로 받은 내용을 보여 드려요. ({error})
          </p>
        )}

        {/* 화면 전체는 고정, 스크롤은 채팅 메시지 목록과 시트 패널 내용(tabpanel)에서만 */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <section
            aria-label="아리랑 채팅"
            className="flex h-[50dvh] min-h-0 shrink-0 flex-col border-b border-line lg:h-auto lg:w-[440px] lg:border-r lg:border-b-0"
          >
            <ChatPanel snapshot={snapshot} onActionApplied={handleActionApplied} />
          </section>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <SheetPanel
              snapshot={snapshot}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              highlight={highlight}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
