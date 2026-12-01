"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

interface TopBarProps {
  title: string;
  fetchedAt: string | null;
  /** 지금 보고 있는 시트의 구글 시트 ID. 비어 있으면 버튼을 끈다 */
  sheetId: string | null;
  /** 알림함처럼 시트가 아닌 화면에서는 "구글 시트에서 열기"를 숨긴다 */
  showSheetLink?: boolean;
  /** 마지막 /api/sheets 가 실패했으면 그 사유 → "연결이 끊겼어요 · N초 전 데이터". 다시 성공하면 null */
  syncError?: string | null;
}

/** DESIGN.md 5장: 높이 56px, 제목 + "N초 전 동기화" + "구글 시트에서 열기" */
export function TopBar({ title, fetchedAt, sheetId, showSheetLink = true, syncError = null }: TopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-8">
      <h1 className="truncate text-xl leading-7 font-[750] tracking-[-0.02em] text-ink">{title}</h1>
      <div className="flex items-center gap-3">
        <SyncLabel fetchedAt={fetchedAt} error={syncError} />
        {!showSheetLink ? null : sheetId ? (
          <a
            href={`https://docs.google.com/spreadsheets/d/${sheetId}/edit`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-[650] whitespace-nowrap text-ink-secondary hover:bg-hover"
          >
            구글 시트에서 열기
            <ExternalLink className="size-4" aria-hidden />
          </a>
        ) : (
          <span
            title="시트가 아직 연결되지 않았어요"
            className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 px-2.5 text-sm font-[650] whitespace-nowrap text-ink-muted"
          >
            구글 시트에서 열기
            <ExternalLink className="size-4" aria-hidden />
          </span>
        )}
      </div>
    </header>
  );
}

/** "N초 전 동기화". 마지막 읽기가 실패했으면 text-danger-fg "연결이 끊겼어요 · N초 전 데이터" (사유는 title) */
function SyncLabel({ fetchedAt, error }: { fetchedAt: string | null; error: string | null }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!fetchedAt) {
    return <span className="text-[13px] leading-[18px] text-ink-muted">동기화 중</span>;
  }

  const seconds = Math.max(0, Math.floor((now - new Date(fetchedAt).getTime()) / 1000));
  const ago = seconds < 60 ? `${seconds}초 전` : `${Math.floor(seconds / 60)}분 전`;

  if (error) {
    return (
      <span role="status" title={error} className="text-[13px] leading-[18px] whitespace-nowrap text-danger-fg">
        연결이 끊겼어요 · {ago} 데이터
      </span>
    );
  }

  return (
    <span className="text-[13px] leading-[18px] whitespace-nowrap text-ink-muted">
      {ago} 동기화
    </span>
  );
}
