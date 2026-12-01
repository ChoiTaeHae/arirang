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
  mockSheetCreatedReply,
  mockSwapRequestedReply,
} from "@/lib/mock/chat";
import { mockCreateSwap } from "@/lib/mock/swaps";
import { inputFromPreview, mockCreateSheet } from "@/lib/mock/sheets";
import type { AgentChat, UseAgentChatOptions } from "./use-agent-chat";
import { chatStorageKey, loadChat, useSaveChat } from "./chat-storage";

/** 가짜 답이 오기까지 기다리는 시간 (진짜처럼 보이게) */
const REPLY_DELAY_MS = 700;
const APPLY_DELAY_MS = 600;

/**
 * 가짜 대화 (NEXT_PUBLIC_USE_MOCK=1, 시연 예비). lib/mock/chat.ts 의 가짜 답을 돌려준다.
 * 진짜 대화는 use-live-agent-chat.ts — 둘 다 같은 모양을 돌려주고, 고르는 건 use-agent-chat.ts.
 */
export function useMockAgentChat({ snapshot, actor, onActionApplied }: UseAgentChatOptions): AgentChat {
  // 대화는 계정별로 sessionStorage 에 (계정마다 ChatPanel 이 새로 그려지므로 처음 한 번만 읽음)
  const storageKey = chatStorageKey("mock", actor.memberId);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = loadChat<ChatMessage[]>(storageKey);
    if (!saved) return createInitialMessages();
    // 처리 중에 계정을 바꿨던 카드는 다시 누를 수 있게
    return saved.map((m) => ({
      ...m,
      parts: m.parts.map((p) =>
        p.type === "action" && p.state === "applying" ? { ...p, state: "pending" as const } : p,
      ),
    }));
  });
  useSaveChat(storageKey, messages);
  const [status, setStatus] = useState<ChatStatus>("ready");

  // 타이머 콜백에서 최신 값을 읽기 위한 ref
  const snapshotRef = useRef(snapshot);
  const actorRef = useRef(actor);
  const messagesRef = useRef(messages);
  const onAppliedRef = useRef(onActionApplied);
  const busyRef = useRef(false);
  useEffect(() => {
    snapshotRef.current = snapshot;
    actorRef.current = actor;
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

  /** requestId = 교환 요청 카드를 확인해서 만든 요청 (카드가 그 상태를 따라감) */
  const setProposalState = useCallback(
    (proposalId: string, state: ProposalState, requestId?: string) => {
      setMessages((prev) =>
        prev.map((m) => ({
          ...m,
          parts: m.parts.map((p) =>
            p.type === "action" && p.proposal.id === proposalId
              ? { ...p, state, ...(requestId ? { requestId } : {}) }
              : p,
          ),
        })),
      );
    },
    [],
  );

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
      reply(() => {
        const snap = snapshotRef.current;
        const pending = snap.swaps.filter((r) => r.status === "대기");
        return mockReply(text, snap, actorRef.current, pending);
      });
    },
    [append, reply],
  );

  const confirmAction = useCallback(
    (proposalId: string, choice?: string) => {
      const proposal = findPendingProposal(messagesRef.current, proposalId);
      if (!proposal || busyRef.current) return;

      // 교환 요청: 칸은 그대로, 요청 + 상대 알림만 남김 (= /api/chat/confirm → 상대가 알림함에서 수락)
      if (proposal.action.type === "swap") {
        const [mine, theirs] = proposal.action.changedCells;
        if (!mine?.date || !theirs?.date) return;
        setProposalState(proposalId, "applying");
        reply(() => {
          const { action, request } = mockCreateSwap(snapshotRef.current, actorRef.current, {
            category: mine.category,
            fromDate: mine.date!,
            toDate: theirs.date!,
          });
          if (!action.ok || !request) {
            setProposalState(proposalId, "failed");
            return [{ type: "text", text: action.reason ?? "실행하지 못했어요." }];
          }
          setProposalState(proposalId, "applied", request.id);
          onAppliedRef.current?.(action);
          return mockSwapRequestedReply(request);
        }, APPLY_DELAY_MS);
        return;
      }

      // 시트 생성: 지금 스냅샷으로 다시 검사 → sessionStorage 에 새 시트 (= /api/chat/confirm → 새 탭 + 연결된 시트 한 줄)
      if (proposal.action.type === "createSheet") {
        const preview = proposal.action.newSheet;
        if (!preview) return;
        setProposalState(proposalId, "applying");
        reply(() => {
          const action = mockCreateSheet(snapshotRef.current, actorRef.current, inputFromPreview(preview));
          setProposalState(proposalId, action.ok ? "applied" : "failed");
          if (action.ok) onAppliedRef.current?.(action);
          return mockSheetCreatedReply(action);
        }, APPLY_DELAY_MS);
        return;
      }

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
