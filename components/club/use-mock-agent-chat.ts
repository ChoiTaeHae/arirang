"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  findPendingProposal,
  type ChatMessage,
  type ChatPart,
  type ChatStatus,
  type ProposalState,
} from "@/lib/chat";
import {
  createInitialMessages,
  mockAppliedReply,
  mockChooseAnother,
  mockReply,
  mockResolveChoice,
} from "@/lib/mock/chat";
import type { AgentChat, UseAgentChatOptions } from "./use-agent-chat";

/** 가짜 답이 오기까지 기다리는 시간 (진짜처럼 보이게) */
const REPLY_DELAY_MS = 700;
const APPLY_DELAY_MS = 600;

/**
 * 가짜 대화 (NEXT_PUBLIC_USE_MOCK=1, 시연 예비). lib/mock/chat.ts 의 가짜 답을 돌려준다.
 * 진짜 대화는 use-live-agent-chat.ts — 둘 다 같은 모양을 돌려주고, 고르는 건 use-agent-chat.ts.
 */
export function useMockAgentChat({ snapshot, onActionApplied }: UseAgentChatOptions): AgentChat {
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
