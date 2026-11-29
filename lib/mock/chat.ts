/**
 * 시연용 가짜 대화 — /api/chat(아리랑 에이전트)이 붙기 전까지 채팅 화면이 씀.
 *
 * - 빠른 명령 3개("이번 주 담당자 알려줘" / "한별빛 12/8 찬양 못 한대" / "목요일 3시 동방 비어?")에만 답한다.
 * - 답에 나오는 사람·순번은 lib/mock/snapshot.ts(seed) 기준. 이름은 모두 가상.
 * - 진짜 에이전트에서는 후보 고르기·배치 횟수 비교를 규칙 기반 도구(reassignDuty)가 한다 (CLAUDE.md 2장).
 */
import type { ActionProposal, ChatMessage, ChatPart } from "@/lib/chat";
import type { AgentAction, ClubSnapshot } from "@/lib/types";
import { formatShortDate, isSameWeek, referenceDate } from "@/lib/date";

/** 채팅 입력창 위 빠른 명령 */
export const QUICK_COMMANDS = [
  "이번 주 담당자 알려줘",
  "한별빛 12/8 찬양 못 한대",
  "목요일 3시 동방 비어?",
] as const;

const TARGET = { date: "2026-12-08", role: "싱어", seq: 1 } as const;

/* ----------------------------------------------------- 배치 변경 제안 */

function swapAction(after: string, reason: string, notice: string): AgentAction {
  return {
    type: "assign",
    ok: true,
    summary: `12/8 찬양 싱어 1: 한별빛 → ${after}`,
    reason,
    changedCells: [
      {
        category: "찬양",
        date: TARGET.date,
        role: TARGET.role,
        seq: TARGET.seq,
        before: "한별빛",
        after,
      },
    ],
    notifications: [
      {
        id: `mock-n-${after}-${TARGET.date}`,
        to: after,
        content: notice,
        category: "찬양",
        date: TARGET.date,
        createdAt: "2026-12-08T09:00:00+09:00",
        read: false,
      },
    ],
  };
}

/** 1순위 제안: 오은솔 (신청함 · 12/8 미배치 · 지금까지 배치 0회) */
const proposalOeunsol: ActionProposal = {
  id: "p-oeunsol",
  overview: "찬양 배치표에서 **대체 가능한 2명**을 비교했어요",
  steps: [
    "찬양 배치표에서 12/8 싱어 1이 한별빛인 것을 확인했어요.",
    "12/8에 싱어로 신청했고 그날 맡은 역할이 없는 사람을 찾았어요. 오은솔, 장하늘이에요.",
    "지금까지 배치 횟수를 비교했어요. 오은솔 0회, 장하늘 1회예요.",
  ],
  question: "12/8 찬양 싱어 1을 오은솔로 바꿀까요?",
  context: "한별빛이 12/8 찬양에 못 온다고 했어요.",
  action: swapAction(
    "오은솔",
    "오은솔은 12/8에 **싱어로 신청했고** 아직 배치되지 않았어요. 지금까지 배치 **0회**로 가장 적어요.",
    "오은솔님, 12/8(화) 찬양 싱어 1을 맡아 주세요. 한별빛 대신 들어가게 됐어요.",
  ),
};

/** "다른 사람 고르기"를 눌렀을 때: 장하늘 (신청함 · 12/8 미배치 · 배치 1회) */
const proposalJanghaneul: ActionProposal = {
  id: "p-janghaneul",
  overview: "남은 후보 **1명**을 다시 확인했어요",
  steps: [
    "오은솔을 빼고 12/8에 싱어로 신청한 사람을 다시 찾았어요.",
    "장하늘은 12/8에 맡은 역할이 없어요. 지금까지 배치 1회예요.",
  ],
  question: "12/8 찬양 싱어 1을 장하늘로 바꿀까요?",
  context: "오은솔 대신 다음 후보를 골랐어요.",
  action: swapAction(
    "장하늘",
    "장하늘은 12/8에 **싱어로 신청했고** 그날 맡은 역할이 없어요. 지금까지 배치 **1회**예요.",
    "장하늘님, 12/8(화) 찬양 싱어 1을 맡아 주세요. 한별빛 대신 들어가게 됐어요.",
  ),
};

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

function proposedName(proposal: ActionProposal): string | null {
  return proposal.action.changedCells[0]?.after ?? null;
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
          "빛소리 시트 3개를 연결해 두었어요. 담당 변경, 동방 예약, 이번 주 담당자 확인을 말로 부탁하면 돼요.",
        ),
      ],
    },
    { id: "init-2", role: "user", parts: [text("한별빛 12/8 찬양 못 한대")] },
    {
      id: "init-3",
      role: "assistant",
      parts: proposalParts(proposalOeunsol, "12/8 찬양 싱어 1을 대신할 사람을 찾았어요."),
    },
  ];
}

/* ------------------------------------------------------------ 답하기 */

/** 사용자가 보낸 말에 대한 가짜 답 */
export function mockReply(input: string, snapshot: ClubSnapshot): ChatPart[] {
  const q = input.replace(/\s+/g, "");

  if (q.includes("한별빛") && q.includes("못")) return replyReassign(snapshot);
  if (q.includes("담당")) return [text(replyThisWeek(snapshot))];
  if (q.includes("동방")) {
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

/** "다른 사람 고르기"를 눌렀을 때의 가짜 답 */
export function mockChooseAnother(proposal: ActionProposal): ChatPart[] {
  if (proposedName(proposal) === proposedName(proposalOeunsol)) {
    return proposalParts(proposalJanghaneul, "그럼 다음 후보를 볼게요.");
  }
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
  const board = snapshot.boards.find((b) => b.sheet.category === "찬양");
  const i = board?.dates.indexOf(TARGET.date) ?? -1;
  const slot = board?.slots.find((s) => s.role === TARGET.role && s.seq === TARGET.seq);
  const current = i >= 0 ? slot?.assignees[i] : undefined;

  if (current !== "한별빛") {
    return [
      text(
        current
          ? `12/8 찬양 싱어 1은 이미 **${current}**로 바뀌어 있어요. 한별빛은 그날 다른 역할이 없어요.`
          : "12/8 찬양에서 한별빛이 맡은 자리를 찾지 못했어요.",
      ),
    ];
  }
  return proposalParts(proposalOeunsol, "12/8 찬양 싱어 1을 대신할 사람을 찾았어요.");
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
