"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessage } from "@/lib/chat";
import type { AgentAction, ClubSnapshot, DemoSession, SwapRequest } from "@/lib/types";
import { findSwap } from "@/lib/swaps";
import { CREATE_SHEET_COMMAND, QUICK_COMMANDS as MOCK_QUICK_COMMANDS } from "@/lib/mock/chat";
import { USE_MOCK } from "@/lib/snapshot";
import { AgentActionCard } from "./agent-action-card";
import { AriRow } from "./ari-row";
import { DocList } from "./doc-row";
import { LoginNoticeItem, useLoginNotices } from "./login-notice";
import { RichText } from "./rich-text";
import { useAgentChat } from "./use-agent-chat";
import { cn } from "@/lib/utils";

/**
 * 채팅 입력창 위 빠른 명령. 진짜 아리랑에는 타임테이블 예약 도구가 아직 없어서 배치 알림으로. 마지막은 시트 생성(대표 계정으로).
 * 빠짐 예시는 첫 번째 배치표 시트의 짧은 이름을 넣는다 (시트 이름을 코드에 고정하지 않기).
 */
function quickCommands(snapshot: ClubSnapshot): readonly string[] {
  if (USE_MOCK) return MOCK_QUICK_COMMANDS;
  const board = snapshot.boards.find((b) => b.sheet.kind === "배치표");
  return [
    "이번 주 담당자 알려줘",
    ...(board ? [`한별빛 12/8 ${board.sheet.category} 못 한대`] : []),
    "12/8 배치 알림 보내줘",
    CREATE_SHEET_COMMAND,
  ];
}

interface ChatPanelProps {
  snapshot: ClubSnapshot;
  /** 로그인한 계정 — 아리랑 요청에 같이 보냄 */
  actor: DemoSession;
  onActionApplied: (action: AgentAction) => void;
  /** 로그인 알림 안내의 "알림함 열기" */
  onOpenInbox: () => void;
}

/**
 * 동아리 메인 왼쪽 아리랑 채팅 — 메시지 목록(스크롤) + 빠른 명령 + 입력창.
 * 대화 상태와 보내기는 useAgentChat 하나에서만 다룬다.
 */
export function ChatPanel({ snapshot, actor, onActionApplied, onOpenInbox }: ChatPanelProps) {
  const { messages, status, sendMessage, confirmAction, chooseAnother, cancelAction } = useAgentChat({
    snapshot,
    actor,
    onActionApplied,
  });
  // 로그인·계정 전환 때 읽지 않은 알림 안내 (대화 맨 위, LLM 없이)
  const myName = snapshot.members.find((m) => m.id === actor.memberId)?.name ?? actor.name;
  const notices = useLoginNotices(snapshot, actor.memberId, myName);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const busy = status !== "ready";
  const canSend = !busy && draft.trim().length > 0;

  // 새 메시지·카드 상태가 바뀌면 맨 아래로
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    sendMessage(draft);
    setDraft("");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        role="log"
        aria-label="대화 내용"
        aria-live="polite"
        className="relative min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6"
      >
        {notices.map((n, i) => (
          <LoginNoticeItem key={n.id} notice={n} showAvatar={i === 0} onOpenInbox={onOpenInbox} />
        ))}
        {messages.map((m, i) => (
          <MessageItem
            key={m.id}
            message={m}
            // 연속된 아리 메시지는 첫 메시지에만 프로필 (맨 위 로그인 알림 안내도 아리 메시지)
            showAvatar={i === 0 ? notices.length === 0 : messages[i - 1].role !== "assistant"}
            swaps={snapshot.swaps}
            busy={busy}
            onConfirm={confirmAction}
            onChooseAnother={chooseAnother}
            onCancel={cancelAction}
          />
        ))}
        {status === "submitted" && (
          <p className="text-[13px] leading-[18px] text-ink-muted">아리가 시트를 확인하고 있어요.</p>
        )}
      </div>

      <div className="shrink-0 px-6 pt-2 pb-5">
        {/* 한 줄 고정, 넘치면 가로 스크롤 (스크롤바 숨김). 패널 끝까지 밀리도록 좌우 여백을 안쪽으로 */}
        <div className="-mx-6 mb-3 flex flex-nowrap gap-2 overflow-x-auto px-6 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {quickCommands(snapshot).map((command) => (
            <button
              key={command}
              type="button"
              disabled={busy}
              onClick={() => sendMessage(command)}
              className="h-8 shrink-0 rounded-full bg-canvas px-3 text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink ring-1 ring-line-strong hover:bg-hover disabled:pointer-events-none disabled:text-ink-muted"
            >
              {command}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 rounded-md bg-canvas p-1.5 ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-jade-400"
        >
          <label htmlFor="chat-input" className="sr-only">
            아리에게 부탁하기
          </label>
          <input
            id="chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="아리에게 부탁할 일을 적어 주세요"
            autoComplete="off"
            className="h-[38px] min-w-0 flex-1 bg-transparent px-2.5 text-[15px] text-ink outline-none placeholder:text-ink-muted focus-visible:outline-none"
          />
          {/* 전송 = 아리랑에게 맡기는 버튼이라 비취 (DESIGN.md 2장). 비어 있으면 투명도 대신 배경 없는 muted 글자 */}
          <button
            type="submit"
            disabled={!canSend}
            className={cn(
              "h-[38px] shrink-0 rounded-md px-4 text-sm font-[650] whitespace-nowrap",
              canSend
                ? "bg-jade-600 text-white shadow-press hover:bg-jade-800"
                : "pointer-events-none text-ink-muted",
            )}
          >
            전송
          </button>
        </form>
      </div>
    </div>
  );
}

function MessageItem({
  message,
  showAvatar,
  swaps,
  busy,
  onConfirm,
  onChooseAnother,
  onCancel,
}: {
  message: ChatMessage;
  /** 아리 메시지 앞 프로필을 보일지 (연속된 아리 메시지의 첫 메시지만) */
  showAvatar: boolean;
  /** 교환 요청 카드가 보낸 요청의 상태를 찾을 곳 (club-screen 이 만료 판정까지 한 값) */
  swaps: SwapRequest[];
  busy: boolean;
  onConfirm: (proposalId: string, choice?: string) => void;
  onChooseAnother: (proposalId: string) => void;
  onCancel: (proposalId: string) => void;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-lg bg-surface-muted px-4 py-2.5 text-[15px] leading-[23px] whitespace-pre-line text-ink">
          <span className="sr-only">나: </span>
          {message.parts.map((p) => (p.type === "text" ? p.text : null))}
        </p>
      </div>
    );
  }

  // 아리랑 답 = 말풍선 없이 본문 글자. 시트 변경 제안은 카드로, 찾은 문서는 문서 줄 목록으로
  return (
    <AriRow showAvatar={showAvatar}>
      <div className="space-y-3">
        <span className="sr-only">아리: </span>
        {message.parts.map((p, i) =>
          p.type === "text" ? (
            <p key={i} className="text-[15px] leading-[23px] whitespace-pre-line text-ink">
              <RichText text={p.text} />
            </p>
          ) : p.type === "docs" ? (
            <DocList key={i} docs={p.docs} />
          ) : (
            <AgentActionCard
              key={p.proposal.id}
              proposal={p.proposal}
              state={p.state}
              swapRequest={findSwap(swaps, p.requestId)}
              disabled={busy}
              onConfirm={(choice) => onConfirm(p.proposal.id, choice)}
              onChooseAnother={() => onChooseAnother(p.proposal.id)}
              onCancel={() => onCancel(p.proposal.id)}
            />
          ),
        )}
      </div>
    </AriRow>
  );
}
