"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  findPendingProposal,
  newSheetDocPart,
  type ActionProposal,
  type ChatMessage,
  type ChatPart,
  type ChatStatus,
  type ProposalState,
} from "@/lib/chat";
import type { AgentAction, ClubDoc, ClubSnapshot, SwapRequest } from "@/lib/types";
import type { AgentChat, UseAgentChatOptions } from "./use-agent-chat";
import { chatStorageKey, loadChat, useSaveChat } from "./chat-storage";

/**
 * 진짜 아리랑 대화 — useChat(/api/chat) + 확인은 POST /api/chat/confirm (tasks.md 3.2).
 *
 * - 제안 도구 part(`tool-listCandidates` 등)가 output-available 이면:
 *   output 이 ActionProposal → 확인 카드, { ok: false, reason } → 글자.
 *   조회 도구(getDuties, findMember)는 그리지 않는다 (LLM 이 글로 답함).
 * - `tool-searchDocs` 가 output-available 이면: ok → 문서 줄 목록(docs part, 답 글자 아래),
 *   ok:false → reason + suggestions(문서 제목)를 글자로.
 * - 확인 결과 한 줄, 오류 안내처럼 LLM 을 거치지 않은 아리랑 답은 화면에만 끼워 넣는다
 *   (useChat 기록에 넣지 않으므로 다음 요청 때 LLM 에 보내지 않음).
 */

/** 확인 카드로 그리는 제안 도구 */
const PROPOSAL_TOOLS = new Set([
  "tool-listCandidates",
  "tool-prepareAssignmentNotice",
  "tool-requestApplications",
  "tool-requestSwap",
  "tool-createSheet",
  "tool-reserveRoom",
]);

const RETRY_TEXT = "잠시 뒤 다시 시도해 주세요.";

/**
 * 채팅 요청 실패 → 아리랑 답 글자. 서버가 { error } 를 주면(시트 읽기 실패 등) 그 문장을, 아니면 RETRY_TEXT.
 * 처리한 오류라 console.warn 으로만 남긴다 (console.error 는 개발 모드에서 Next 오류 표시를 띄움).
 */
function chatErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  try {
    const body = JSON.parse(message) as { error?: unknown };
    if (typeof body.error === "string" && body.error) return body.error;
  } catch {
    // JSON 이 아니면 기본 문구
  }
  return RETRY_TEXT;
}
/** 서버 maxDuration(30초)보다 조금 길게 — 그래도 답이 없으면 끊고 안내 */
const CHAT_TIMEOUT_MS = 40_000;
const CONFIRM_TIMEOUT_MS = 35_000;

/** 화면에만 끼워 넣는 아리랑 답. anchor = 이 답이 뒤에 붙는 useChat 메시지 id (null 이면 맨 앞) */
interface LocalReply {
  anchor: string | null;
  message: ChatMessage;
}

/** 계정별로 sessionStorage 에 두는 대화 (chat-storage.ts) */
interface SavedLiveChat {
  uiMessages: UIMessage[];
  localReplies: LocalReply[];
  proposalStates: Record<string, ProposalState>;
  requestIds: Record<string, string>;
}

/** 확인 중에 계정을 바꿨으면 그 카드는 결과를 모르므로 다시 누를 수 있게 */
function restoreStates(states: Record<string, ProposalState>): Record<string, ProposalState> {
  return Object.fromEntries(
    Object.entries(states).map(([id, st]) => [id, st === "applying" ? "pending" : st]),
  );
}

interface ConfirmResponse {
  action?: AgentAction;
  reply?: string;
  /** 교환 요청 카드를 확인했을 때 새로 만든 요청 (상태 '대기') */
  request?: SwapRequest;
  error?: string;
}

export function useLiveAgentChat({ snapshot, actor, onActionApplied }: UseAgentChatOptions): AgentChat {
  const actorRef = useRef(actor);
  const onAppliedRef = useRef(onActionApplied);
  useEffect(() => {
    actorRef.current = actor;
    onAppliedRef.current = onActionApplied;
  });

  // useChat 은 요청할 때마다 가장 최근 transport 를 쓰므로, 계정이 바뀌면 새 transport 로
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat", body: { actor } }),
    [actor],
  );

  // 이 계정의 지난 대화 (계정마다 ChatPanel 이 새로 그려지므로 처음 한 번만 읽음)
  const storageKey = chatStorageKey("live", actor.memberId);
  const [saved] = useState(() => loadChat<SavedLiveChat>(storageKey));

  const [localReplies, setLocalReplies] = useState<LocalReply[]>(saved?.localReplies ?? []);
  const [proposalStates, setProposalStates] = useState<Record<string, ProposalState>>(() =>
    restoreStates(saved?.proposalStates ?? {}),
  );
  // 교환 요청 카드 id → 확인해서 만든 교환요청 id (카드가 요청 상태를 따라가게)
  const [requestIds, setRequestIds] = useState<Record<string, string>>(saved?.requestIds ?? {});
  const [confirming, setConfirming] = useState(false);

  const uiMessagesRef = useRef<UIMessage[]>([]);
  /** 지금 답(마지막 아리랑 메시지)에 확인 카드가 이미 나왔는지 */
  const cardShownInLastReply = useCallback(() => {
    const last = uiMessagesRef.current.at(-1);
    if (!last || last.role !== "assistant") return false;
    return toChatMessage(last, {}, {})?.parts.some((p) => p.type === "action") ?? false;
  }, []);
  /** extra = 답 글자 아래에 붙일 것 (시트 생성 뒤 새 시트 문서 줄) */
  const addReply = useCallback((text: string, extra: ChatPart[] = []) => {
    const last = uiMessagesRef.current.at(-1);
    setLocalReplies((prev) => [
      ...prev,
      {
        anchor: last?.id ?? null,
        message: { id: crypto.randomUUID(), role: "assistant", parts: [{ type: "text", text }, ...extra] },
      },
    ]);
  }, []);

  const {
    messages: uiMessages,
    status: chatStatus,
    sendMessage: send,
    stop,
    clearError,
  } = useChat({
    // 대화는 계정별 (계정을 바꾸면 그 계정 대화만)
    id: actor.memberId,
    messages: saved?.uiMessages ?? [],
    transport,
    onError: (error) => {
      // 확인 카드가 이미 나온 뒤(LLM 의 마무리 문장 단계)에 실패했으면 카드만 남기고 안내는 붙이지 않는다
      if (cardShownInLastReply()) {
        console.warn("[아리랑 채팅] 카드가 나온 뒤 마무리 문장에서 실패 (안내 생략)", error);
        return;
      }
      console.warn("[아리랑 채팅]", error);
      addReply(chatErrorText(error));
    },
  });
  useEffect(() => {
    uiMessagesRef.current = uiMessages;
  });

  const toSave = useMemo<SavedLiveChat>(
    () => ({ uiMessages, localReplies, proposalStates, requestIds }),
    [uiMessages, localReplies, proposalStates, requestIds],
  );
  useSaveChat(storageKey, toSave);

  // 시간 초과: 답이 너무 오래 안 오면 끊고 안내
  const waiting = chatStatus === "submitted" || chatStatus === "streaming";
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => {
      stop();
      // 카드는 이미 나왔고 마무리 문장만 늦는 경우: 카드만 남긴다
      if (cardShownInLastReply()) {
        console.warn("[아리랑 채팅] 카드가 나온 뒤 마무리 문장이 시간 안에 오지 않음 (안내 생략)");
        return;
      }
      addReply(RETRY_TEXT);
    }, CHAT_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [waiting, stop, addReply, cardShownInLastReply]);

  const greeting = greetingMessage(snapshot);
  const messages = useMemo(() => {
    const out: ChatMessage[] = [greeting];
    const pushReplies = (anchor: string | null) => {
      for (const r of localReplies) if (r.anchor === anchor) out.push(r.message);
    };
    pushReplies(null);
    for (const m of uiMessages) {
      const converted = toChatMessage(m, proposalStates, requestIds);
      if (converted) out.push(converted);
      pushReplies(m.id);
    }
    return out;
  }, [greeting, uiMessages, localReplies, proposalStates, requestIds]);

  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  });

  // 도구만 부르고 아직 보여 줄 글자가 없는 동안은 "확인하고 있어요"로 보이게
  const last = uiMessages.at(-1);
  const nothingShownYet =
    chatStatus === "streaming" && (last?.role !== "assistant" || !toChatMessage(last, {}, {}));
  const status: ChatStatus =
    confirming || chatStatus === "submitted" || nothingShownYet
      ? "submitted"
      : chatStatus === "streaming"
        ? "streaming"
        : "ready"; // "error"도 입력은 다시 받는다 (안내는 onError 에서)

  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = status !== "ready";
  });

  const sendMessage = useCallback(
    (input: string) => {
      const text = input.trim();
      if (!text || busyRef.current) return;
      clearError();
      void send({ text });
    },
    [send, clearError],
  );

  const setProposalState = useCallback((id: string, state: ProposalState) => {
    setProposalStates((prev) => ({ ...prev, [id]: state }));
  }, []);

  const confirmAction = useCallback(
    async (proposalId: string, choice?: string) => {
      const proposal = findPendingProposal(messagesRef.current, proposalId);
      if (!proposal || busyRef.current) return;
      if (proposal.candidates && !choice) return;

      busyRef.current = true;
      setConfirming(true);
      setProposalState(proposalId, "applying");
      try {
        const res = await fetch("/api/chat/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proposalId, choice, actor: actorRef.current }),
          signal: AbortSignal.timeout(CONFIRM_TIMEOUT_MS),
        });
        const body = (await res.json().catch(() => null)) as ConfirmResponse | null;

        if (!res.ok || !body?.action) {
          // 400 은 서버가 준 사유(예: 사람을 안 고름), 500·형식 오류는 다시 시도 안내. 카드는 다시 누를 수 있게
          setProposalState(proposalId, "pending");
          addReply(res.status < 500 && body?.error ? body.error : RETRY_TEXT);
          return;
        }

        const { action, reply, request } = body;
        if (!action.ok) {
          setProposalState(proposalId, "failed");
          addReply(action.reason ?? reply ?? "실행하지 못했어요.");
          return;
        }

        if (request) setRequestIds((prev) => ({ ...prev, [proposalId]: request.id }));
        setProposalState(proposalId, "applied");
        addReply(reply || "완료했어요.", action.newSheet ? [newSheetDocPart(action.newSheet)] : []);
        onAppliedRef.current?.(action);
      } catch (error) {
        console.warn("[아리랑 확인]", error);
        setProposalState(proposalId, "pending");
        addReply(RETRY_TEXT);
      } finally {
        setConfirming(false);
      }
    },
    [addReply, setProposalState],
  );

  const cancelAction = useCallback(
    (proposalId: string) => {
      if (!findPendingProposal(messagesRef.current, proposalId) || busyRef.current) return;
      setProposalState(proposalId, "dismissed");
    },
    [setProposalState],
  );

  // 진짜 제안 도구는 "다른 사람 고르기" 모양(후보 없는 배치 변경)을 만들지 않는다. 혹시 오면 취소와 같게
  const chooseAnother = cancelAction;

  return {
    messages,
    status,
    sendMessage,
    confirmAction: (id, choice) => void confirmAction(id, choice),
    chooseAnother,
    cancelAction,
  };
}

/* ------------------------------------------------------------ 변환 */

function greetingMessage(snapshot: ClubSnapshot): ChatMessage {
  const count = snapshot.boards.length + (snapshot.room ? 1 : 0);
  return {
    id: "greeting",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: `${snapshot.settings.clubName} 시트 ${count}개를 연결해 두었어요. 담당 변경, 배치 알림, 신청 받기, 이번 주 담당자 확인을 말로 부탁하면 돼요.`,
      },
    ],
  };
}

/** useChat 메시지 → 채팅 화면 메시지. 보여 줄 것이 없으면 null */
function toChatMessage(
  message: UIMessage,
  states: Record<string, ProposalState>,
  requestIds: Record<string, string>,
): ChatMessage | null {
  if (message.role === "system") return null;
  const parts: ChatPart[] = [];

  // 찾은 문서는 아리랑 답("○○를 찾았어요.") 아래에 오도록 모아 두었다가 맨 끝에
  const docParts: ChatPart[] = [];

  for (const part of message.parts) {
    if (part.type === "text") {
      if (part.text.trim()) parts.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type === "tool-searchDocs") {
      const tool = part as { state?: string; output?: unknown };
      if (tool.state !== "output-available") continue;
      const docPart = toDocsPart(tool.output);
      if (docPart) docParts.push(docPart);
      continue;
    }
    if (!PROPOSAL_TOOLS.has(part.type)) continue;
    const tool = part as { state?: string; output?: unknown };
    if (tool.state !== "output-available") continue;

    const output = tool.output;
    if (isProposal(output)) {
      parts.push({
        type: "action",
        proposal: output,
        state: states[output.id] ?? "pending",
        requestId: requestIds[output.id],
      });
    } else if (isRejection(output) && part.type !== "tool-reserveRoom") {
      // 동방 예약 거절은 아리 답이 사유와 빈 시간 제안(suggestions)을 같이 말하므로(prompt 6-2-1) 사유를 또 끼우지 않는다
      parts.push({ type: "text", text: output.reason });
    }
  }

  parts.push(...docParts);
  if (parts.length === 0) return null;
  return { id: message.id, role: message.role, parts };
}

/** searchDocs 결과 (lib/agent/tools/docs.ts SearchDocsResult) → 문서 줄 목록 또는 글자 */
function toDocsPart(output: unknown): ChatPart | null {
  if (!output || typeof output !== "object") return null;
  const v = output as { ok?: unknown; docs?: unknown; reason?: unknown; suggestions?: unknown };
  if (v.ok === true && Array.isArray(v.docs)) {
    const docs = (v.docs as ClubDoc[]).filter((d) => d && typeof d.title === "string");
    return docs.length > 0 ? { type: "docs", docs } : null;
  }
  if (v.ok === false && typeof v.reason === "string") {
    const titles = Array.isArray(v.suggestions)
      ? v.suggestions.filter((t): t is string => typeof t === "string")
      : [];
    const text = titles.length > 0 ? `${v.reason}\n문서함에 있는 문서: ${titles.join(", ")}` : v.reason;
    return { type: "text", text };
  }
  return null;
}

function isProposal(value: unknown): value is ActionProposal {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ActionProposal>;
  return (
    typeof v.id === "string" &&
    typeof v.question === "string" &&
    !!v.action &&
    Array.isArray(v.action.changedCells)
  );
}

function isRejection(value: unknown): value is { ok: false; reason: string } {
  if (!value || typeof value !== "object") return false;
  const v = value as { ok?: unknown; reason?: unknown };
  return v.ok === false && typeof v.reason === "string";
}
