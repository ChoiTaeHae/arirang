/**
 * 시연용 가짜 대화 — /api/chat(아리랑 에이전트)이 붙기 전까지 채팅 화면이 씀.
 *
 * - 빠른 명령 4개("이번 주 담당자 알려줘" / "한별빛 12/8 찬양 못 한대" / "목요일 3시 동방 비어?" /
 *   "12/10 아침묵상 못 해. 12/14랑 바꾸고 싶어" / "입회원서 어딨어?")에만 답한다.
 *   문서는 말 속에 문서함 문서 제목이 있을 때만 searchDocs(진짜 도구와 같은 코드)로 찾아 문서 줄로 보여 준다. 교환 요청은 날짜 두 개 + "바꾸/교환"이면 어느 날짜든 받는다.
 *   시트 짧은 이름("찬양" 등)은 snapshot.ts 의 연결된 시트에서 꺼내 쓴다.
 * - 답에 나오는 사람·순번은 lib/mock/snapshot.ts(seed) 기준. 이름은 모두 가상.
 * - 진짜 에이전트에서는 후보 목록을 규칙 기반 도구(listCandidates)가 만들고, 대표가 고르면 assignDuty 가 바꾼다 (CLAUDE.md 2장).
 */
import type { ActionProposal, ChatMessage, ChatPart } from "@/lib/chat";
import type { AgentAction, ChangedCell, ClubSnapshot, DemoSession, SwapRequest } from "@/lib/types";
import { formatShortDate, isSameWeek, referenceDate } from "@/lib/date";
import { checkSwap, createSwapRequest, swapBoards } from "@/lib/agent/tools/swap";
import { formatNoticeDate } from "@/lib/agent/tools/notifications";
import { josa } from "@/lib/agent/tools/korean";
import { searchDocs } from "@/lib/agent/tools/docs";
import { createSheetCard, planCreateSheet, SHEET_WEEKDAYS } from "@/lib/agent/tools/create-sheet";
import { newSheetDocPart } from "@/lib/chat";
import { mockSnapshot } from "@/lib/mock/snapshot";

/**
 * 가짜 대화가 다루는 시트 = 가짜 스냅샷의 첫 번째 배치표·타임테이블.
 * 짧은 이름(`관련`)을 snapshot.ts 한 곳에서만 정하도록 여기서는 꺼내 쓴다 (이름을 바꿔도 대화가 따라감).
 */
const BOARD_CAT = mockSnapshot.boards.find((b) => b.sheet.kind === "배치표")?.sheet.category ?? "";
const ROOM_CAT = mockSnapshot.room?.sheet.category ?? "";
const SWAP_CAT = mockSnapshot.boards.find((b) => b.sheet.mode === "당사자 교환")?.sheet.category ?? "";

/** 시트 생성 빠른 명령 (진짜 모드 chat-panel.tsx 와 같은 문장) */
export const CREATE_SHEET_COMMAND = "청소 당번표 만들어줘. 12월 월~목, 부원 전체 돌아가면서";

/** 채팅 입력창 위 빠른 명령. 마지막은 교환 요청 (강바다 계정으로 — seed/README.md ④) */
export const QUICK_COMMANDS: readonly string[] = [
  "이번 주 담당자 알려줘",
  `한별빛 12/8 ${BOARD_CAT} 못 한대`,
  `목요일 3시 ${ROOM_CAT} 비어?`,
  ...(SWAP_CAT ? [`12/10 ${SWAP_CAT} 못 해. 12/14랑 바꾸고 싶어`] : []),
  ...(mockSnapshot.docs.some((d) => d.title === "입회원서") ? ["입회원서 어딨어?"] : []),
  CREATE_SHEET_COMMAND,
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

/**
 * 같은 제안이 대화에 여러 번 나와도 카드마다 상태가 따로 가도록 id 를 새로 붙인다.
 * 대화가 sessionStorage 에 남으므로(계정별) 새로고침 뒤에도 겹치지 않게 순번 대신 무작위
 */
function proposalParts(proposal: ActionProposal, lead: string): ChatPart[] {
  const suffix = crypto.randomUUID().slice(0, 8);
  return [
    text(lead),
    { type: "action", proposal: { ...proposal, id: `${proposal.id}-${suffix}` }, state: "pending" },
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

/**
 * 사용자가 보낸 말에 대한 가짜 답.
 * actor = 말하는 사람 (교환 요청은 본인 날짜만), pendingSwaps = 지금 '대기' 중인 교환 요청 (겹침 검사)
 */
export function mockReply(
  input: string,
  snapshot: ClubSnapshot,
  actor: DemoSession,
  pendingSwaps: SwapRequest[],
): ChatPart[] {
  const q = input.replace(/\s+/g, "");

  const sheet = replyCreateSheet(input, q, snapshot, actor);
  if (sheet) return sheet;
  const swap = replySwap(q, snapshot, actor, pendingSwaps);
  if (swap) return swap;
  const docs = replyDocs(input, q, snapshot);
  if (docs) return docs;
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

/**
 * 문서 찾기: 말 속에 문서함 문서 제목이 있으면 진짜 모드와 같은 모양으로
 * ("**입회원서**를 찾았어요." + 문서 줄 목록). 제목이 없으면 null → 다른 가짜 답으로.
 */
function replyDocs(input: string, q: string, snapshot: ClubSnapshot): ChatPart[] | null {
  const named = snapshot.docs.some((d) => q.includes(d.title.replace(/\s+/g, "")));
  if (!named) return null;
  const result = searchDocs(snapshot, input);
  if (!result.ok) return null;
  const first = result.docs[0].title;
  const more = result.docs.length > 1 ? ` 외 ${result.docs.length - 1}개` : "";
  // 굵게는 제목에만: josa 는 "입회원서를"처럼 붙여서 돌려주므로 조사만 떼어 씀
  const particle = more ? "를" : josa(first, "을/를").slice(first.length);
  return [text(`**${first}**${more}${particle} 찾았어요.`), { type: "docs", docs: result.docs }];
}

/** 단일 제안 모양 카드의 "다른 사람 고르기"를 눌렀을 때의 가짜 답 (지금 가짜 대화는 후보 모양만 씀) */
export function mockChooseAnother(): ChatPart[] {
  return [
    text("12/8에 싱어로 신청한 사람 중에는 더 고를 사람이 없어요. 시트에서 직접 정해 주세요."),
  ];
}

/** "변경하고 알림 보내기"가 끝났을 때의 가짜 답 */
/**
 * 시트 생성 (createSheet 흉내): "○○ 만들어줘. N월 월~목, …" 에서 이름·달·요일을 뽑는다.
 * 진짜 모드에서는 LLM 이 설정값을 뽑지만, 날짜·돌림 배치·거절은 같은 규칙 함수(planCreateSheet)가 한다.
 * 짧은 이름은 시트 이름의 첫 낱말, 대상은 부원 전체. 달이나 요일이 없으면 되묻는다.
 */
function replyCreateSheet(input: string, q: string, snapshot: ClubSnapshot, actor: DemoSession): ChatPart[] | null {
  if (!q.includes("만들")) return null;
  const name = input.match(/^(.+?)\s*(?:을|를)?\s*만들/)?.[1]?.trim() ?? "";
  const month = Number(input.match(/(\d{1,2})\s*월/)?.[1] ?? NaN);
  const range = input.match(/([월화수목금토일])\s*~\s*([월화수목금토일])/);
  if (!name || !Number.isFinite(month) || !range) {
    return [text("어느 기간, 무슨 요일에 할지 알려 주세요. 예: \"12월 월~목, 부원 전체 돌아가면서\"")];
  }
  const from = SHEET_WEEKDAYS.indexOf(range[1] as (typeof SHEET_WEEKDAYS)[number]);
  const to = SHEET_WEEKDAYS.indexOf(range[2] as (typeof SHEET_WEEKDAYS)[number]);
  const year = Number(referenceDate(snapshot.settings.demoDate).slice(0, 4));
  const mm = String(month).padStart(2, "0");
  const last = new Date(year, month, 0).getDate();
  const sheetInput = {
    name,
    category: name.split(/\s+/)[0],
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(last).padStart(2, "0")}`,
    weekdays: SHEET_WEEKDAYS.slice(from, to + 1),
  };
  const plan = planCreateSheet(snapshot, actor, sheetInput);
  if (!plan.ok) return [text(plan.reason)];
  const proposal: ActionProposal = { id: `mock-sheet-${Date.now()}`, ...createSheetCard(sheetInput, plan) };
  return proposalParts(proposal, "첫 두 주를 미리 보여 드릴게요. 카드에서 확인해 주세요.");
}

/** 가짜 모드 시트 생성 결과 한 줄 + 새 시트 문서 줄 */
export function mockSheetCreatedReply(action: AgentAction): ChatPart[] {
  if (!action.ok || !action.newSheet) return [text(action.reason ?? "실행하지 못했어요.")];
  const { name, category } = action.newSheet.sheet;
  return [
    text(`**${name}** 시트를 만들었어요. 시트 패널의 **${category}** 탭에서 볼 수 있어요.`),
    newSheetDocPart(action.newSheet),
  ];
}

export function mockAppliedReply(action: AgentAction): ChatPart[] {
  const names = [...new Set(action.notifications.map((n) => n.to))];
  return [
    text(names.length ? `바꿨어요. ${names.join(", ")}에게 알림을 보냈어요.` : "바꿨어요."),
  ];
}

/* ----------------------------------------------------- 교환 요청 (날짜목록) */

/**
 * "12/10 아침묵상 못 해. 12/14랑 바꾸고 싶어" → 교환 요청 카드.
 * 진짜 에이전트의 requestSwap(lib/agent/proposals.ts proposeSwap)과 같은 검사·문구. 교환 말이 아니면 null
 */
function replySwap(
  q: string,
  snapshot: ClubSnapshot,
  actor: DemoSession,
  pending: SwapRequest[],
): ChatPart[] | null {
  if (!/바꾸|바꿔|교환/.test(q)) return null;
  const days = [...q.matchAll(/(\d{1,2})\/(\d{1,2})/g)].map(
    ([, m, d]) => `-${m.padStart(2, "0")}-${d.padStart(2, "0")}`,
  );
  if (days.length < 2) return null;

  const boards = swapBoards(snapshot);
  const board = boards.find((b) => q.includes(b.sheet.category.replace(/\s+/g, ""))) ?? boards[0];
  if (!board) return [text("당사자끼리 바꾸는 시트가 연결되어 있지 않아요.")];
  // 시트 목록의 날짜에서 월/일이 같은 것 (연도는 시트가 정함)
  const toDate = (suffix: string) => board.dates.find((d) => d.endsWith(suffix)) ?? `0000${suffix}`;
  const input = { category: board.sheet.category, fromDate: toDate(days[0]), toDate: toDate(days[1]) };

  const check = checkSwap(snapshot, actor, input, pending);
  if (!check.ok) {
    const more = check.suggestions?.length ? ` (${check.suggestions.join(", ")})` : "";
    return [text(check.reason + more)];
  }
  const { from, to } = check;
  const fd = formatNoticeDate(input.fromDate);
  const td = formatNoticeDate(input.toDate);
  const role = board.slots[0]?.role ?? "담당";
  const { notifications } = createSwapRequest(snapshot, check, input);
  const proposal: ActionProposal = {
    id: "p-swap",
    overview: `${input.category} 목록에서 ${td} 담당 **${to}**에게 보낼 교환 요청을 만들었어요`,
    steps: [
      `${fd} ${input.category} 담당이 ${from}인 것을 확인했어요.`,
      `${td} 담당은 ${josa(to, "이에요/예요")}.`,
      `${josa(to, "이/가")} 수락해야 두 날짜가 맞바뀌어요. 바뀌면 대표에게도 알려요.`,
      `${to}에게 갈 알림: ${notifications[0]?.content ?? ""}`,
    ],
    question: `${fd} ${from} ↔ ${td} ${to} 교환을 ${to}에게 요청할까요?`,
    context: `${josa(from, "이/가")} ${fd} ${input.category}에 못 한다고 했어요.`,
    action: {
      type: "swap",
      ok: true,
      summary: `${input.category} ${fd} ${from} ↔ ${td} ${to} 교환 요청`,
      changedCells: [
        { category: input.category, date: input.fromDate, role, seq: null, before: from, after: to },
        { category: input.category, date: input.toDate, role, seq: null, before: to, after: from },
      ],
      notifications,
    },
  };
  return proposalParts(proposal, `${td} ${input.category} 담당은 ${josa(to, "이에요/예요")}. ${to}에게 교환을 요청할게요.`);
}

/** 교환 요청 카드 확인이 끝났을 때의 가짜 답 (= appliedReply 의 교환 요청 문구) */
export function mockSwapRequestedReply(request: SwapRequest): ChatPart[] {
  return [text(`${request.to}에게 교환 요청을 보냈어요. 수락하면 날짜가 바뀌고 알려 드릴게요.`)];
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
