"use client";

import { useState } from "react";
import type { ClubSnapshot } from "@/lib/types";
import { josa } from "@/lib/agent/tools/korean";
import { formatShortDate } from "@/lib/date";
import { loadChat, useSaveChat } from "./chat-storage";
import { AriRow } from "./ari-row";
import { RichText } from "./rich-text";

/**
 * 로그인·계정 전환 때 읽지 않은 알림 안내 (LLM 없이 화면 코드로).
 *
 * - 그 계정 대화 맨 위에 아리랑 메시지 한 번: "**{이름}님, 새 알림 N건이 있어요.**" + 가장 최근 알림 한 줄 + "알림함 열기"(채운 버튼).
 * - 안내한 알림 id 는 계정별로 sessionStorage 에 기억해서(안내 목록의 ids) 다시 안내하지 않는다.
 *   아직 안내하지 않은 읽지 않은 알림이 하나라도 있을 때만 새 안내를 만든다. N = 지금 읽지 않은 알림 전체.
 * - ChatPanel 이 계정마다 새로 그려지므로(key={memberId}) 처음 렌더에서 한 번만 계산하면 된다.
 */

export interface LoginNotice {
  id: string;
  /** 굵은 첫 줄 */
  title: string;
  /** 가장 최근 알림 한 줄 */
  latest: string;
  /** 이 안내에 포함한 알림 id (다시 안내하지 않을 것) */
  ids: string[];
}

function noticeKey(memberId: string): string {
  return `arirang:login-notice:${memberId}`;
}

/** 지금 스냅샷에서 새로 안내할 것 (없으면 null). 저장소는 읽기만 해서 여러 번 불러도 같은 결과 */
function nextNotice(snapshot: ClubSnapshot, name: string, stored: LoginNotice[]): LoginNotice | null {
  const seen = new Set(stored.flatMap((n) => n.ids));
  const unread = snapshot.notifications
    .filter((n) => n.to === name && !n.read)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!unread.some((n) => !seen.has(n.id))) return null;

  const latest = unread[0];
  const request = latest.requestId ? snapshot.swaps.find((r) => r.id === latest.requestId) : undefined;
  return {
    id: `notice-${latest.id}-${unread.length}`,
    title: `**${name}님, 새 알림 ${unread.length}건이 있어요.**`,
    latest: request
      ? `${josa(request.from, "이/가")} ${formatShortDate(latest.date)} 교환을 요청했어요.`
      : latest.content,
    ids: unread.map((n) => n.id),
  };
}

/** 이 계정의 안내 목록 (저장된 것 + 이번에 새로 만든 것) */
export function useLoginNotices(snapshot: ClubSnapshot, memberId: string, name: string): LoginNotice[] {
  const key = noticeKey(memberId);
  const [notices] = useState<LoginNotice[]>(() => {
    const stored = loadChat<LoginNotice[]>(key) ?? [];
    const next = nextNotice(snapshot, name, stored);
    return next ? [...stored, next] : stored;
  });
  useSaveChat(key, notices);
  return notices;
}

export function LoginNoticeItem({
  notice,
  showAvatar,
  onOpenInbox,
}: {
  notice: LoginNotice;
  showAvatar: boolean;
  onOpenInbox: () => void;
}) {
  return (
    <AriRow showAvatar={showAvatar}>
      <div className="space-y-1">
        <span className="sr-only">아리: </span>
        <p className="text-[15px] leading-[23px] text-ink">
          <RichText text={notice.title} />
        </p>
        <p className="text-[15px] leading-[23px] text-ink-secondary">{notice.latest}</p>
        {/* 알림 안내 버튼 (DESIGN.md 6장): 채운 일반 버튼, 작은 크기 */}
        <button
          type="button"
          onClick={onOpenInbox}
          className="mt-2 h-8 rounded-md bg-fill-primary px-3 text-sm font-[650] whitespace-nowrap text-white shadow-press hover:bg-fill-primary-hover"
        >
          알림함 열기
        </button>
      </div>
    </AriRow>
  );
}
