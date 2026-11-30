"use client";

import type { ChatMessage, ChatStatus } from "@/lib/chat";
import type { AgentAction, ClubSnapshot, DemoSession } from "@/lib/types";
import { USE_MOCK } from "@/lib/snapshot";
import { useLiveAgentChat } from "./use-live-agent-chat";
import { useMockAgentChat } from "./use-mock-agent-chat";

export interface UseAgentChatOptions {
  /** 지금 화면의 스냅샷 — 첫 인사·가짜 답을 만들 때만 씀. 진짜 에이전트는 서버에서 시트를 직접 읽음 */
  snapshot: ClubSnapshot;
  /** 로그인한 계정 — /api/chat, /api/chat/confirm 요청에 같이 보냄 (권한 확인) */
  actor: DemoSession;
  /** 시트 변경·알림 기록이 끝났을 때 (화면이 바뀐 칸을 강조하고 시트를 바로 다시 읽음) */
  onActionApplied?: (action: AgentAction) => void;
}

/** 채팅 화면이 쓰는 것 전부. 진짜·가짜 대화가 같은 모양을 돌려준다 */
export interface AgentChat {
  messages: ChatMessage[];
  status: ChatStatus;
  sendMessage: (text: string) => void;
  /** 확인 카드 실행. 후보 중에서 고르기 카드면 고른 이름(choice)을 같이 보냄 (tasks.md 3.3) */
  confirmAction: (proposalId: string, choice?: string) => void;
  /** 단일 제안 모양의 "다른 사람 고르기" (가짜 대화 예전 모양에서만) */
  chooseAnother: (proposalId: string) => void;
  /** "취소" — 화면에서만 닫음 (시트는 그대로) */
  cancelAction: (proposalId: string) => void;
}

/**
 * 아리랑 채팅의 대화 상태와 보내기. 채팅 화면은 이 훅만 쓴다.
 *
 * - 기본: useChat + /api/chat, 확인은 /api/chat/confirm (use-live-agent-chat.ts, tasks.md 3.2)
 * - NEXT_PUBLIC_USE_MOCK=1: lib/mock/chat.ts 가짜 대화 (시연 예비, use-mock-agent-chat.ts)
 *
 * USE_MOCK 은 빌드 때 정해지는 상수라 렌더마다 같은 훅이 불린다.
 */
export const useAgentChat: (options: UseAgentChatOptions) => AgentChat = USE_MOCK
  ? useMockAgentChat
  : useLiveAgentChat;
