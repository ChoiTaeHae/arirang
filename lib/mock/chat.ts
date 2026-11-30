/**
 * 시연용 가짜 대화 — /api/chat(아리랑 에이전트)이 붙기 전까지 채팅 화면이 씀.
 *
 * - 빠른 명령 3개("이번 주 담당자 알려줘" / "한별빛 12/8 찬양 못 한대" / "목요일 3시 동방 비어?")에만 답한다.
 *   시트 짧은 이름("찬양" 등)은 snapshot.ts 의 연결된 시트에서 꺼내 쓴다.
 * - 답에 나오는 사람·순번은 lib/mock/snapshot.ts(seed) 기준. 이름은 모두 가상.
 * - 진짜 에이전트에서는 후보 목록을 규칙 기반 도구(listCandidates)가 만들고, 대표가 고르면 assignDuty 가 바꾼다 (CLAUDE.md 2장).
 */
import type { ActionProposal, ChatMessage, ChatPart } from "@/lib/chat";
import type { AgentAction, ChangedCell, ClubSnapshot } from "@/lib/types";
import { formatShortDate, isSameWeek, referenceDate } from "@/lib/date";
import { mockSnapshot } from "@/lib/mock/snapshot";

/**
 * 가짜 대화가 다루는 시트 = 가짜 스냅샷의 첫 번째 배치표·타임테이블.
 * 짧은 이름(`관련`)을 snapshot.ts 한 곳에서만 정하도록 여기서는 꺼내 쓴다 (이름을 바꿔도 대화가 따라감).
 */
const BOARD_CAT = mockSnapshot.boards.find((b) => b.sheet.kind === "배치표")?.sheet.category ?? "";
const ROOM_CAT = mockSnapshot.room?.sheet.category ?? "";

/** 채팅 입력창 위 빠른 명령 */
export const QUICK_COMMANDS: readonly string[] = [
  "이번 주 담당자 알려줘",
  `한별빛 12/8 ${BOARD_CAT} 못 한대`,
  `목요일 3시 ${ROOM_CAT} 비어?`,
];

const TARGET = { date: "2026-12-08", role: "싱어", seq: 1 } as const;

/* ----------------------------------------------------- 배치 변경 제안 */

const BEFORE = "한별빛";

/** 바꿀 칸 하나. after = null 이면 아직 고르지 않은 상태 */
function targetCell(after: string | null): ChangedCell {
  return {
    category: BOARD_CAT,
    date: TARGET.date,
    role: TARGET.role,
    seq: TARGET.seq,
    before: BEFORE,
    after,
  };
}

/**
 * 후보 중에서 고르기 (tasks.md 3.3, lib/agent/tools/candidates.ts 의 candidateCard() 와 같은 문구).
 * 후보 = 12/8 싱어 신청 ∧ 그날 자리 없음, 배치 횟수 적은 순으로 나열만 한다 (추천·미리 선택 없음).
 */
const proposalPick: ActionProposal = {
  id: "p-pick",
  overview: `${BOARD_CAT} 시트에서 **바꿀 수 있는 2명**을 찾았어요`,
  steps: [
    `${BOARD_CAT} 시트에서 12/8 ${BOARD_CAT} 싱어 1이 한별빛인 것을 확인했어요.`,
    "12/8에 싱어로 신청한 사람은 오은솔, 장하늘이에요.",
    "남은 사람의 지금까지 배치 횟수: 오은솔 0회, 장하늘 1회.",
  ],
  question: `12/8 ${BOARD_CAT} 싱어 1을 누구로 바꿀까요?`,
  context: `한별빛이 12/8 ${BOARD_CAT}에 못 온다고 했어요.`,
  candidates: [
    { name: "오은솔", count: 0 },
    { name: "장하늘", count: 1 },
  ],
  action: {
    type: "assign",
    ok: true,
    summary: `12/8 ${BOARD_CAT} 싱어 1 바꿀 사람 고르기`,
    changedCells: [targetCell(null)],
    notifications: [],
  },
};

/** 대표가 고른 이름으로 실제 변경 내용을 만든다 (진짜 에이전트에서는 assignDuty). 후보가 아니면 null */
export function mockResolveChoice(proposal: ActionProposal, name: string): AgentAction | null {
  if (!proposal.candidates?.some((c) => c.name === name)) return null;
  return {
    type: "assign",
    ok: true,
    summary: `12/8 ${BOARD_CAT} 싱어 1: ${BEFORE} → ${name}`,
    changedCells: [targetCell(name)],
    notifications: [
      {
        id: `mock-n-${name}-${TARGET.date}-${Date.now()}`,
        to: name,
        content: `${name}님, 12/8(화) ${BOARD_CAT} 싱어 1을 맡아 주세요. ${BEFORE} 대신 들어가게 됐어요.`,
        category: BOARD_CAT,
        date: TARGET.date,
        createdAt: "2026-12-08T09:00:00+09:00",
        read: false,
      },
    ],
  };
}

function text(t: string): ChatPart {
  return { type: "text", text: t };
}

let proposalSeq = 0;

/** 같은 제안이 대화에 여러 번 나와도 카드마다 상태가 따로 가도록 id 를 새로 붙인다 */
function proposalParts(proposal: ActionProposal, lead: string): ChatPart[] {
  proposalSeq += 1;
  return [
    text(lead),
    { type: "action", proposal: { ...proposal, id: `${proposal.id}-${proposalSeq}` }, state: "pending" },
  ];
}

/* ------------------------------------------------------- 처음 대화 */

/** 화면을 처음 열었을 때 보이는 대화 */
export function createInitialMessages(): ChatMessage[] {
  return [
    {
      id: "init-1",
      role: "assistant",
      parts: [
        text(
          `빛소리 시트 3개를 연결해 두었어요. 담당 변경, ${ROOM_CAT} 예약, 이번 주 담당자 확인을 말로 부탁하면 돼요.`,
        ),
      ],
    },
    { id: "init-2", role: "user", parts: [text(QUICK_COMMANDS[1])] },
    {
      id: "init-3",
      role: "assistant",
      parts: proposalParts(proposalPick, `12/8 ${BOARD_CAT} 싱어 1에 들어갈 수 있는 사람을 찾았어요.`),
    },
  ];
}

/* ------------------------------------------------------------ 답하기 */

/** 사용자가 보낸 말에 대한 가짜 답 */
export function mockReply(input: string, snapshot: ClubSnapshot): ChatPart[] {
  const q = input.replace(/\s+/g, "");

  if (q.includes("한별빛") && q.includes("못")) return replyReassign(snapshot);
  if (q.includes("담당")) return [text(replyThisWeek(snapshot))];
  if (ROOM_CAT && q.includes(ROOM_CAT.replace(/\s+/g, ""))) {
    return [
      text(
        "목요일 **15:00~15:30**은 비어 있어요. 15:30부터 16:30까지는 장하늘이 예약해 두었어요.",
      ),
    ];
  }

  return [
    text(
      `지금은 시연용이라 아래 빠른 명령에만 답할 수 있어요. "${QUICK_COMMANDS[0]}"처럼 물어봐 주세요.`,
    ),
  ];
}

/** 단일 제안 모양 카드의 "다른 사람 고르기"를 눌렀을 때의 가짜 답 (지금 가짜 대화는 후보 모양만 씀) */
export function mockChooseAnother(): ChatPart[] {
  return [
    text("12/8에 싱어로 신청한 사람 중에는 더 고를 사람이 없어요. 시트에서 직접 정해 주세요."),
  ];
}

/** "변경하고 알림 보내기"가 끝났을 때의 가짜 답 */
export function mockAppliedReply(action: AgentAction): ChatPart[] {
  const names = [...new Set(action.notifications.map((n) => n.to))];
  return [
    text(names.length ? `바꿨어요. ${names.join(", ")}에게 알림을 보냈어요.` : "바꿨어요."),
  ];
}

function replyReassign(snapshot: ClubSnapshot): ChatPart[] {
  const board = snapshot.boards.find((b) => b.sheet.category === BOARD_CAT);
  const i = board?.dates.indexOf(TARGET.date) ?? -1;
  const slot = board?.slots.find((s) => s.role === TARGET.role && s.seq === TARGET.seq);
  const current = i >= 0 ? slot?.assignees[i] : undefined;

  if (current !== "한별빛") {
    return [
      text(
        current
          ? `12/8 ${BOARD_CAT} 싱어 1은 이미 **${current}**로 바뀌어 있어요. 한별빛은 그날 다른 역할이 없어요.`
          : `12/8 ${BOARD_CAT}에서 한별빛이 맡은 자리를 찾지 못했어요.`,
      ),
    ];
  }
  return proposalParts(proposalPick, `12/8 ${BOARD_CAT} 싱어 1에 들어갈 수 있는 사람을 찾았어요.`);
}

/** 기준일이 속한 주의 배치표를 그대로 읽어서 정리 (가짜 답이지만 숫자는 스냅샷에서 계산) */
function replyThisWeek(snapshot: ClubSnapshot): string {
  const today = referenceDate(snapshot.settings.demoDate);
  const blocks: string[] = [];

  for (const board of snapshot.boards) {
    board.dates.forEach((date, i) => {
      if (!isSameWeek(date, today)) return;
      const filled = board.slots.filter((s) => s.assignees[i]);
      const body = filled.length
        ? board.slots
            .map((s) => {
              const role = s.seq === null ? s.role : `${s.role} ${s.seq}`;
              return `${role} ${s.assignees[i] ?? "미배치"}`;
            })
            .join(" · ")
        : "아직 배치되지 않았어요.";
      blocks.push(`**${board.sheet.category} ${formatShortDate(date)}**\n${body}`);
    });
  }

  if (blocks.length === 0) return "이번 주에는 배치된 일정이 없어요.";
  return `이번 주 담당자예요.\n\n${blocks.join("\n\n")}`;
}
