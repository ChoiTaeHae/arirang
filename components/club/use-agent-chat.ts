"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActionProposal, ChatMessage, ChatPart, ChatStatus, ProposalState } from "@/lib/chat";
import type { AgentAction, ClubSnapshot } from "@/lib/types";
import {
  createInitialMessages,
  mockAppliedReply,
  mockChooseAnother,
  mockReply,
  mockResolveChoice,
} from "@/lib/mock/chat";

/** 가짜 답이 오기까지 기다리는 시간 (진짜처럼 보이게) */
const REPLY_DELAY_MS = 700;
const APPLY_DELAY_MS = 600;

interface UseAgentChatOptions {
  /** 지금 화면의 스냅샷 — 가짜 답을 만들 때만 씀. 진짜 에이전트는 서버에서 시트를 직접 읽음 */
  snapshot: ClubSnapshot;
  /** 시트 변경이 끝났을 때 (화면이 바뀐 칸을 강조) */
  onActionApplied?: (action: AgentAction) => void;
}

/**
 * 아리랑 채팅의 대화 상태와 보내기. 채팅 화면은 이 훅만 쓴다.
 *
 * 지금은 lib/mock/chat.ts 의 가짜 답을 돌려준다. /api/chat 이 생기면 이 훅 안만 바꾸면 된다.
 *
 *   const chat = useChat({ transport: new DefaultChatTransport({ api: "/api/chat", body: { actor } }) });
 *   - messages  ← chat.messages 의 `tool-reassignDuty` 등 part 를 `{ type: "action", proposal, state }` 로 변환
 *   - status    ← chat.status
 *   - sendMessage(text)       ← chat.sendMessage({ text })
 *   - confirmAction(id, name) ← 확인 도구(addToolResult 또는 "변경해 줘" 메시지)로 실행 요청.
 *                               후보 중에서 고르기 카드면 고른 이름(name)을 같이 보냄 (tasks.md 3.3)
 *   - chooseAnother(id)       ← chat.sendMessage({ text: "다른 사람으로 골라줘" }) (단일 제안 모양만)
 *   - cancelAction(id)        ← 화면에서만 닫음 (시트는 그대로)
 */
export function useAgentChat({ snapshot, onActionApplied }: UseAgentChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>(createInitialMessages);
  const [status, setStatus] = useState<ChatStatus>("ready");

  // 타이머 콜백에서 최신 값을 읽기 위한 ref
  const snapshotRef = useRef(snapshot);
  const messagesRef = useRef(messages);
  const onAppliedRef = useRef(onActionApplied);
  const busyRef = useRef(false);
  useEffect(() => {
    snapshotRef.current = snapshot;
    messagesRef.current = messages;
    onAppliedRef.current = onActionApplied;
  });

  const timers = useRef<number[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((id) => window.clearTimeout(id));
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const append = useCallback((role: ChatMessage["role"], parts: ChatPart[]) => {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role, parts }]);
  }, []);

  const setProposalState = useCallback((proposalId: string, state: ProposalState) => {
    setMessages((prev) =>
      prev.map((m) => ({
        ...m,
        parts: m.parts.map((p) =>
          p.type === "action" && p.proposal.id === proposalId ? { ...p, state } : p,
        ),
      })),
    );
  }, []);

  /** 아리랑이 답하는 동안 다른 요청을 막고, 끝나면 풀기 */
  const reply = useCallback(
    (makeParts: () => ChatPart[], ms = REPLY_DELAY_MS) => {
      busyRef.current = true;
      setStatus("submitted");
      later(() => {
        append("assistant", makeParts());
        busyRef.current = false;
        setStatus("ready");
      }, ms);
    },
    [append, later],
  );

  const sendMessage = useCallback(
    (input: string) => {
      const text = input.trim();
      if (!text || busyRef.current) return;
      append("user", [{ type: "text", text }]);
      reply(() => mockReply(text, snapshotRef.current));
    },
    [append, reply],
  );

  const confirmAction = useCallback(
    (proposalId: string, choice?: string) => {
      const proposal = findPendingProposal(messagesRef.current, proposalId);
      if (!proposal || busyRef.current) return;
      // 후보 중에서 고르기: 고른 이름으로 실제 변경 내용을 정함. 후보에 없는 이름이면 실행하지 않음
      const action = proposal.candidates
        ? choice
          ? mockResolveChoice(proposal, choice)
          : null
        : proposal.action;
      if (!action) return;
      setProposalState(proposalId, "applying");
      reply(() => {
        setProposalState(proposalId, "applied");
        onAppliedRef.current?.(action);
        return mockAppliedReply(action);
      }, APPLY_DELAY_MS);
    },
    [reply, setProposalState],
  );

  const cancelAction = useCallback(
    (proposalId: string) => {
      if (!findPendingProposal(messagesRef.current, proposalId) || busyRef.current) return;
      setProposalState(proposalId, "dismissed");
    },
    [setProposalState],
  );

  const chooseAnother = useCallback(
    (proposalId: string) => {
      const proposal = findPendingProposal(messagesRef.current, proposalId);
      if (!proposal || busyRef.current) return;
      setProposalState(proposalId, "dismissed");
      reply(() => mockChooseAnother());
    },
    [reply, setProposalState],
  );

  return { messages, status, sendMessage, confirmAction, chooseAnother, cancelAction };
}

function findPendingProposal(messages: ChatMessage[], proposalId: string): ActionProposal | null {
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type === "action" && p.proposal.id === proposalId && p.state === "pending") {
        return p.proposal;
      }
    }
  }
  return null;
}
