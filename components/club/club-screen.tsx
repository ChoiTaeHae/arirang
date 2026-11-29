"use client";

import { use, useState } from "react";
import type { Category } from "@/lib/types";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { PANEL_TABS, SheetPanel } from "./sheet-panel";
import { useClubSnapshot } from "./use-club-snapshot";

// TODO: 시연용 로그인(DemoSession, localStorage) 붙이면 그 계정으로 바꾸기
const FALLBACK_MEMBER_ID = "m01";

export function ClubScreen({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = use(params);
  const { snapshot, error } = useClubSnapshot(clubId);
  const [activeTab, setActiveTab] = useState<Category>(PANEL_TABS[0]);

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

        {/* 화면 전체는 고정, 스크롤은 시트 패널 내용(tabpanel)에서만 */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* 채팅 영역 — 아리랑 에이전트 채팅이 들어올 자리 (지금은 비워 둠) */}
          <section
            aria-label="아리랑 채팅"
            className="min-h-60 shrink-0 border-b border-line lg:w-[440px] lg:border-r lg:border-b-0"
          />

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <SheetPanel snapshot={snapshot} activeTab={activeTab} onTabChange={setActiveTab} />
          </div>
        </div>
      </div>
    </div>
  );
}
