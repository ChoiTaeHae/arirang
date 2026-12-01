"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AgentAction, Category, SwapRequest } from "@/lib/types";
import { applyActions } from "@/lib/changed-cells";
import { respondSwap, swapStatusAt, type SwapAnswer } from "@/lib/swaps";
import { sheetOf } from "@/lib/linked-sheets";
import { useDemoSession } from "@/lib/session";
import { USE_MOCK } from "@/lib/snapshot";
import { Sidebar, type ClubView } from "./sidebar";
import { InboxPanel } from "./inbox-panel";
import { DocsPanel } from "./docs-panel";
import { TopBar } from "./top-bar";
import { ChatPanel } from "./chat-panel";
import { resolveTab, SheetPanel, type CellHighlight } from "./sheet-panel";
import { useClubSnapshot } from "./use-club-snapshot";
import { cn } from "@/lib/utils";

/** 이전 이름 취소선 0.4초 + 바뀌는 움직임 0.35초 (globals.css animate-cell-*) */
const SWAP_MS = 750;
/** DESIGN.md 2장: 방금 바뀐 칸은 3초 뒤 원래대로 */
const HIGHLIGHT_MS = 3000;

export function ClubScreen({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = use(params);
  const router = useRouter();
  const { session, ready: sessionReady } = useDemoSession();
  const { snapshot: fetched, error, refresh } = useClubSnapshot(clubId);
  // 고른 탭(시트 짧은 이름). null = 아직 안 고름 → 첫 번째 연결된 시트 (resolveTab)
  const [pickedTab, setPickedTab] = useState<Category | null>(null);
  const [view, setView] = useState<ClubView>("home");

  // 시연용 로그인: 고른 계정이 없으면 계정 선택 화면으로
  useEffect(() => {
    if (sessionReady && !session) router.replace("/");
  }, [sessionReady, session, router]);

  // 브라우저 탭 제목 "아리랑 · {동아리 이름}" — 기본은 page.tsx generateMetadata. 시트에서 동아리 이름이 바뀌면 따라가게
  // (되돌리는 정리 함수는 두지 않음: 정리 때 "아리랑"으로 바꾸면 메인에서도 제목이 "아리랑"으로 돌아간 적이 있음)
  const clubName = fetched?.settings.clubName;
  useEffect(() => {
    if (clubName) document.title = `아리랑 · ${clubName}`;
  }, [clubName]);

  // 실행한 변경을 polling 결과 위에 겹쳐 보여 준다.
  // - 가짜 데이터: 시트가 실제로 안 바뀌므로 계속 겹침
  // - 진짜 시트: 바로 다시 읽은 결과가 올 때까지만 겹침 (그동안 옛 값이 보이거나 애니메이션이 옛 값으로 돌지 않게)
  const [appliedActions, setAppliedActions] = useState<AgentAction[]>([]);
  // 알림함을 열어 읽은 알림 — 가짜 데이터는 polling 때마다 read:false 로 돌아오므로 화면에서 겹쳐 둔다
  // TODO: /api 가 생기면 알림함 시트의 `읽음` 칸도 같이 갱신
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(() => new Set());
  // 이번에 알림함을 열 때 읽지 않았던 알림 — 열어 둔 동안은 굵게 보여서 무엇이 새로 왔는지 알 수 있게
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(() => new Set());
  // 방금 수락·거절한 교환 요청 — 다시 읽은 스냅샷이 올 때까지 겹쳐서 버튼이 다시 보이지 않게
  const [swapOverrides, setSwapOverrides] = useState<SwapRequest[]>([]);

  const snapshot = useMemo(() => {
    if (!fetched) return null;
    const applied = applyActions(fetched, appliedActions);
    // 교환 요청 상태: 방금 답한 것은 겹치고, 시트에 아직 '대기'여도 24시간이 지났으면 '만료'로 (lib/swaps.ts)
    const swaps = applied.swaps
      .map((r) => swapOverrides.find((o) => o.id === r.id) ?? r)
      .map((r) => ({ ...r, status: swapStatusAt(r, applied.fetchedAt) }));
    return {
      ...applied,
      swaps,
      notifications:
        readIds.size === 0
          ? applied.notifications
          : applied.notifications.map((n) => (readIds.has(n.id) ? { ...n, read: true } : n)),
    };
  }, [fetched, appliedActions, readIds, swapOverrides]);

  // 바뀐 칸 강조: swap(이름 바뀜, 0.75초) → on(3초) → 끝(0.6초에 걸쳐 원래대로, CSS)
  const [highlight, setHighlight] = useState<CellHighlight | null>(null);
  const highlightTimers = useRef<number[]>([]);
  const clearHighlightTimers = useCallback(() => {
    highlightTimers.current.forEach((id) => window.clearTimeout(id));
    highlightTimers.current = [];
  }, []);
  useEffect(() => clearHighlightTimers, [clearHighlightTimers]);

  /** swap = 교환 요청에 답한 결과 (알림함 수락·거절). 다시 읽을 때까지 그 상태를 겹쳐 둔다 */
  const handleActionApplied = useCallback(
    (action: AgentAction, swap?: SwapRequest) => {
      // 알림의 보낸 시각 = 실제로 "변경하고 알림 보내기"를 누른 때
      const sentAt = new Date().toISOString();
      const stamped = {
        ...action,
        notifications: action.notifications.map((n) => ({
          ...n,
          createdAt: sentAt,
        })),
      };
      setAppliedActions((prev) => [...prev, stamped]);
      if (swap) setSwapOverrides((prev) => [...prev.filter((o) => o.id !== swap.id), swap]);
      // 5초 polling 을 기다리지 않고 바로 다시 읽기. 새 값이 오면 겹친 것은 걷어 냄
      // (가짜 데이터는 시트가 안 바뀌므로 배치 변경은 계속 겹침. 교환 요청 결과·만든 시트는 lib/mock/swaps.ts·sheets.ts 에 남아 있어 다시 읽으면 나옴)
      if (!USE_MOCK || swap || action.newSheet) {
        void refresh().finally(() => {
          // 시트 생성: 새 탭이 들어온 스냅샷을 받은 뒤 그 탭으로 (먼저 바꾸면 없는 탭이라 첫 탭이 잠깐 보임)
          if (action.newSheet) setPickedTab(action.newSheet.sheet.category);
          if (!USE_MOCK) setAppliedActions((prev) => prev.filter((a) => a !== stamped));
          if (swap) setSwapOverrides((prev) => prev.filter((o) => o !== swap));
        });
      }
      if (action.newSheet) {
        setView("home");
        setFreshIds(new Set());
        return;
      }
      const cells = action.changedCells;
      if (cells.length === 0) return;

      // 바뀐 시트 탭으로 전환 → SheetPanel 이 바뀐 칸으로 스크롤 (알림함을 보고 있었어도 시트로)
      setView("home");
      setFreshIds(new Set());
      setPickedTab(cells[0].category);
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
    [clearHighlightTimers, refresh],
  );

  if (sessionReady && !session) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <p className="text-[15px] text-ink-secondary">계정 선택 화면으로 이동하고 있어요.</p>
      </div>
    );
  }

  // 처음 불러오는 동안: 화면 틀은 그대로 두고 시트 패널 자리에 "시트를 불러오는 중" (첫 읽기가 실패하면 사유)
  if (!snapshot || !session) {
    return (
      <div className="relative flex h-dvh min-h-0 overflow-hidden">
        <aside aria-hidden className="hidden h-full w-[240px] shrink-0 border-r border-line bg-sidebar-bg md:block" />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="h-14 shrink-0 border-b border-line" />
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="h-[50dvh] shrink-0 border-b border-line lg:h-auto lg:w-[440px] lg:border-r lg:border-b-0" />
            <p
              role="status"
              className={cn(
                "px-8 py-6 text-[15px] leading-[23px]",
                error ? "text-danger-fg" : "text-ink-muted",
              )}
            >
              {error ?? "시트를 불러오는 중"}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /**
   * 알림함의 교환 요청 수락·거절 (POST /api/swaps/{id}, LLM 없음). 실행하지 못하면 사유를 돌려준다.
   * 수락하면 handleActionApplied 가 바뀐 시트 탭으로 옮기고 두 칸을 강조한다.
   */
  async function answerSwap(requestId: string, answer: SwapAnswer): Promise<string | null> {
    if (!snapshot || !session) return null;
    try {
      const { action, request } = await respondSwap(requestId, answer, session, snapshot);
      if (!action.ok) {
        // 이미 처리됨·만료 등: 서버가 준 지금 상태로 보이게 하고 사유를 알림 아래에
        handleActionApplied({ ...action, changedCells: [], notifications: [] }, request);
        return action.reason ?? "처리하지 못했어요.";
      }
      handleActionApplied(action, request);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "잠시 뒤 다시 시도해 주세요.";
    }
  }

  const me = snapshot.members.find((m) => m.id === session.memberId);
  const myName = me?.name ?? session.name;
  const myNotifications = snapshot.notifications.filter((n) => n.to === myName);

  /** 알림함을 열면 내 알림을 모두 읽음으로. 다른 화면으로 나가면 굵은 표시도 끝 */
  function changeView(next: ClubView) {
    if (next === "inbox" && view !== "inbox") {
      const unread = myNotifications.filter((n) => !n.read).map((n) => n.id);
      setFreshIds(new Set(unread));
      if (unread.length > 0) setReadIds((prev) => new Set([...prev, ...unread]));
    } else if (next !== "inbox") {
      setFreshIds(new Set());
    }
    setView(next);
  }
  /** 사이드바 "연결된 시트" 줄: 문서함·알림함을 보던 중이어도 그 시트 탭으로 */
  function openSheet(category: Category) {
    changeView("home");
    setPickedTab(category);
  }
  const activeTab = resolveTab(snapshot, pickedTab);
  const activeSheet = activeTab === null ? undefined : sheetOf(snapshot, activeTab);

  // 화면 틀 = 브라우저 높이(h-dvh) 고정, 브라우저 자체 스크롤 없음. 스크롤은 채팅 목록·시트 패널·사이드바 안에서만.
  // relative: sr-only(position:absolute) 글자들이 페이지 기준으로 잡혀 문서 높이를 늘리지 않게 (12/1 화면이 올라가던 원인)
  // 세로로 나뉜 flex 자식은 min-h-0, 가로로 나뉜 자식은 min-w-0 → 내용이 길어도 틀을 밀어내지 않고 각자 스크롤
  return (
    <div className="relative flex h-dvh min-h-0 overflow-hidden">
      <Sidebar
        snapshot={snapshot}
        me={me}
        view={view}
        onViewChange={changeView}
        openSheet={view === "home" ? activeTab : null}
        onOpenSheet={openSheet}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          title={snapshot.settings.clubName}
          fetchedAt={snapshot.fetchedAt}
          sheetId={activeSheet?.sheetId || null}
          showSheetLink={view === "home"}
          syncError={error}
        />

        {/* 화면 전체는 고정, 스크롤은 채팅 메시지 목록과 시트 패널 내용(tabpanel)에서만 */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          <section
            aria-label="아리랑 채팅"
            className="flex h-[50dvh] min-h-0 min-w-0 shrink-0 flex-col border-b border-line lg:h-auto lg:w-[440px] lg:border-r lg:border-b-0"
          >
            {/* 계정마다 새로 그려서 그 계정 대화만 보이게 (대화는 계정별 sessionStorage, chat-storage.ts) */}
            <ChatPanel
              key={session.memberId}
              snapshot={snapshot}
              actor={session}
              onActionApplied={handleActionApplied}
              onOpenInbox={() => changeView("inbox")}
            />
          </section>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {view === "inbox" ? (
              <InboxPanel
                notifications={myNotifications}
                unreadIds={freshIds}
                swaps={snapshot.swaps}
                onAnswerSwap={answerSwap}
              />
            ) : view === "docs" ? (
              <DocsPanel docs={snapshot.docs} />
            ) : (
              <SheetPanel
                snapshot={snapshot}
                activeTab={activeTab}
                onTabChange={setPickedTab}
                highlight={highlight}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
