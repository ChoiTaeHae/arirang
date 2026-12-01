import type { AgentAction, ClubDoc, NewSheet } from "@/lib/types";

/**
 * 채팅 화면이 쓰는 메시지 모양.
 *
 * AI SDK UIMessage(`{ id, role, parts }`)와 같은 뼈대로 두었다.
 * useChat(/api/chat)으로 바꿀 때는 `tool-*` part 의 output(AgentAction)을
 * 아래 `action` part 로 바꿔 주는 변환만 있으면 화면은 그대로 쓸 수 있다.
 */

export type ChatRole = "user" | "assistant";

/** "ready" 입력 가능 / "submitted" 답 기다리는 중 (useChat status 와 같은 이름) */
export type ChatStatus = "ready" | "submitted" | "streaming" | "error";

/**
 * 시트를 바꾸기 전 확인 카드의 진행 상태
 * - failed: 확인했지만 서버가 실행하지 않음 (권한 없음, 그 사이 시트가 바뀜 …). 사유는 아리랑 답으로
 */
export type ProposalState = "pending" | "applying" | "applied" | "dismissed" | "failed";

/**
 * 에이전트가 시트를 바꾸자고 제안한 내용 (AgentActionCard 한 장).
 * 실제로 시트에 반영될 내용은 `action`(AgentAction) 하나에 다 들어 있고,
 * 나머지는 카드에 보여 줄 설명 문구다.
 */
export interface ActionProposal {
  id: string;
  action: AgentAction;
  /** 카드 맨 위 요약 줄. `**굵게**` 표시 가능 — "찬양 배치표에서 **대체 가능한 2명**을 비교했어요" */
  overview: string;
  /** "과정 보기"를 펼치면 보이는 단계 */
  steps: string[];
  /** 카드 질문 — "12/8 찬양 싱어 1을 오은솔로 바꿀까요?" */
  question: string;
  /** 맥락 한 줄 — "한별빛이 12/8 찬양에 못 온다고 했어요." */
  context: string;
  /**
   * 후보 중에서 고르기 (tasks.md 3.3). 있으면 카드가 후보 목록을 그리고 대표가 한 명을 고른다.
   * listCandidates 가 정한 순서(배치 횟수 적은 순) 그대로 보여 주고, 미리 선택하지 않는다(추천 아님).
   * 이때 `action.changedCells[0]`은 바꿀 칸(before = 빠지는 사람, after = null)만 알려 주고,
   * 실제 변경 내용은 고른 이름으로 확인을 요청했을 때 정해진다.
   */
  candidates?: ProposalCandidate[];
}

export interface ProposalCandidate {
  name: string;
  /** 이 시트에서 지금까지 배치된 횟수 */
  count: number;
}

export type ChatPart =
  /** 본문 글자. `**굵게**`와 줄바꿈 표시 가능 */
  | { type: "text"; text: string }
  | {
      type: "action";
      proposal: ActionProposal;
      state: ProposalState;
      /**
       * 교환 요청 카드(action.type "swap")를 확인해서 만든 `교환요청` 탭의 id.
       * 카드가 스냅샷 swaps 에서 이 요청의 상태를 찾아 "…의 답을 기다리는 중" → 결과 글자로 바꾼다 (tasks.md 3.5)
       */
      requestId?: string;
    }
  /** searchDocs 가 찾은 문서 — 답 아래에 문서 줄(DocRow) 목록으로 그린다 (DESIGN.md 6장, S6) */
  | { type: "docs"; docs: ClubDoc[] };

export interface ChatMessage {
  id: string;
  role: ChatRole;
  parts: ChatPart[];
}

/** 아직 확인을 기다리는 카드 찾기 (이미 실행·취소한 카드는 null) */
export function findPendingProposal(messages: ChatMessage[], proposalId: string): ActionProposal | null {
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type === "action" && p.proposal.id === proposalId && p.state === "pending") {
        return p.proposal;
      }
    }
  }
  return null;
}

/** 만든 시트 → 답 아래 문서 줄 (링크 = 새 탭 주소, 가짜 모드는 "" → "아직 링크가 없어요") */
export function newSheetDocPart(sheet: NewSheet): ChatPart {
  return {
    type: "docs",
    docs: [
      {
        title: sheet.sheet.name,
        url: sheet.url,
        kind: "시트",
        description: `${sheet.sheet.kind} · ${sheet.sheet.mode}`,
      },
    ],
  };
}
