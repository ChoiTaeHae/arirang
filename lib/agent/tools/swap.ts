/**
 * 날짜목록형 교환 요청 (규칙 기반) — 당사자 교환 (tasks.md 3.5, requirements.md 2장)
 *
 * 실제 규칙: 못 하는 사람(A)이 바꾸고 싶은 날짜의 사람(B)과 조율 → 두 사람이 모두 허락해야 교환 → 대표에게 통보.
 *  - 상대(날짜)는 A가 고른다. 아리랑이 정하지 않는다.
 *  - A가 확인하면 '대기' 요청 + B에게 알림(수락·거절 버튼)
 *  - B 수락 → 두 칸 이름 맞바꿈 → A와 대표에게 알림 / B 거절 → A에게 알림
 *  - 24시간 답이 없으면 만료 → A에게 "다른 사람에게 요청해 보세요"
 *  - 상대가 본인이거나, 같은 날짜거나, 그 날짜에 이미 '대기' 요청이 있으면 거절
 *
 * 여기 함수들은 계산만 한다. 시트 기록은 lib/sheets/swaps.ts, lib/sheets/write.ts.
 * 시트는 이름이 아니라 변경 방식(`당사자 교환`)으로 찾는다.
 */
import type {
  AgentAction,
  Category,
  ClubSnapshot,
  DateString,
  DemoSession,
  DutyBoard,
  Notification,
  SwapRequest,
} from "@/lib/types";
import { applyActions } from "@/lib/changed-cells";
import { referenceDate } from "@/lib/date";
import { findBoard } from "./duties";
import { josa } from "./korean";
import { createNotifications, formatNoticeDate } from "./notifications";

export const SWAP_EXPIRE_MS = 24 * 60 * 60 * 1000;

/** 교환할 수 있는 시트 (변경 방식 = 당사자 교환) */
export function findSwapBoard(snapshot: ClubSnapshot, category: Category): DutyBoard | null {
  const board = findBoard(snapshot, category);
  return board && board.sheet.mode === "당사자 교환" ? board : null;
}

export function swapBoards(snapshot: ClubSnapshot): DutyBoard[] {
  return snapshot.boards.filter((b) => b.sheet.mode === "당사자 교환");
}

function assigneeOn(board: DutyBoard, date: DateString): string | null {
  const i = board.dates.indexOf(date);
  return i < 0 ? null : (board.slots[0]?.assignees[i] ?? null);
}

function leaderName(snapshot: ClubSnapshot): string | null {
  return snapshot.members.find((m) => m.position === "대표")?.name ?? null;
}

export interface SwapInput {
  category: Category;
  fromDate: DateString;
  toDate: DateString;
}

export type SwapCheck =
  | { ok: true; board: DutyBoard; from: string; to: string }
  | { ok: false; reason: string; suggestions?: string[] };

/**
 * 요청을 만들 수 있는지 검사. 요청자는 대화하는 사람 본인(actor)이어야 한다.
 * pending = 지금 '대기' 중인 요청들 (만료 처리 뒤)
 */
export function checkSwap(
  snapshot: ClubSnapshot,
  actor: Pick<DemoSession, "name">,
  input: SwapInput,
  pending: SwapRequest[],
): SwapCheck {
  const board = findSwapBoard(snapshot, input.category);
  if (!board) {
    return {
      ok: false,
      reason: `${input.category} 시트는 당사자끼리 교환하는 시트가 아니에요.`,
      suggestions: swapBoards(snapshot).map((b) => b.sheet.category),
    };
  }
  const fd = formatNoticeDate(input.fromDate);
  const td = formatNoticeDate(input.toDate);
  if (input.fromDate === input.toDate) return { ok: false, reason: "같은 날짜끼리는 바꿀 수 없어요." };

  const today = referenceDate(snapshot.settings.demoDate);
  if (input.fromDate < today || input.toDate < today) {
    return { ok: false, reason: "이미 지난 날짜는 바꿀 수 없어요." };
  }

  if (!board.dates.includes(input.fromDate)) {
    return { ok: false, reason: `${input.category} 목록에 ${fd} 날짜가 없어요.` };
  }
  const from = assigneeOn(board, input.fromDate);
  if (from !== actor.name) {
    const mine = board.dates.filter((d, i) => d >= today && board.slots[0]?.assignees[i] === actor.name);
    return {
      ok: false,
      reason: `${fd} ${input.category} 담당은 ${josa(from ?? "빈칸", "이에요/예요")}. 교환 요청은 자기 날짜만 할 수 있어요.`,
      suggestions: mine.map(formatNoticeDate),
    };
  }

  if (!board.dates.includes(input.toDate)) {
    return { ok: false, reason: `${input.category} 목록에 ${td} 날짜가 없어요.` };
  }
  const to = assigneeOn(board, input.toDate);
  if (!to) return { ok: false, reason: `${td}은 담당자가 비어 있어요. 대표에게 말해 주세요.` };
  if (to === from) return { ok: false, reason: `${td}도 본인 날짜예요. 다른 사람의 날짜를 골라 주세요.` };

  const busy = pending.find(
    (r) =>
      r.sheet === input.category &&
      [r.fromDate, r.toDate].some((d) => d === input.fromDate || d === input.toDate),
  );
  if (busy) {
    return {
      ok: false,
      reason: `${formatNoticeDate(busy.fromDate)} ↔ ${formatNoticeDate(busy.toDate)} 교환 요청이 아직 답을 기다리고 있어요. 답이 온 뒤에 다시 요청해 주세요.`,
    };
  }
  return { ok: true, board, from, to };
}

/** 요청 줄 + 상대(B)에게 보낼 알림 (요청id 포함). 아직 시트에 안 씀 */
export function createSwapRequest(
  snapshot: ClubSnapshot,
  check: Extract<SwapCheck, { ok: true }>,
  input: SwapInput,
  now: Date = new Date(),
): { request: SwapRequest; notifications: Notification[] } {
  const id = `s-${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const request: SwapRequest = {
    id,
    sheet: input.category,
    from: check.from,
    fromDate: input.fromDate,
    to: check.to,
    toDate: input.toDate,
    status: "대기",
    createdAt: now.toISOString(),
    decidedAt: null,
  };
  const notifications = createNotifications(
    snapshot,
    [
      {
        to: check.to,
        date: input.toDate,
        category: input.category,
        body: `${josa(check.from, "이/가")} ${input.category} 날짜를 바꾸고 싶어 해요. ${formatNoticeDate(input.fromDate)} ${check.from} ↔ ${formatNoticeDate(input.toDate)} ${check.to} — 수락하거나 거절해 주세요.`,
      },
    ],
    now,
  ).map((n) => ({ ...n, requestId: id }));
  return { request, notifications };
}

/** 24시간이 지난 '대기' 요청 */
export function expiredRequests(requests: SwapRequest[], now: Date = new Date()): SwapRequest[] {
  return requests.filter(
    (r) => r.status === "대기" && now.getTime() - new Date(r.createdAt).getTime() > SWAP_EXPIRE_MS,
  );
}

/** 만료 알림 (요청자에게만) */
export function expireNotifications(snapshot: ClubSnapshot, r: SwapRequest, now?: Date): Notification[] {
  return createNotifications(
    snapshot,
    [
      {
        to: r.from,
        date: r.fromDate,
        category: r.sheet,
        body: `${formatNoticeDate(r.fromDate)} ↔ ${formatNoticeDate(r.toDate)} ${r.sheet} 교환 요청에 ${josa(r.to, "이/가")} 답이 없어요. 다른 사람에게 요청해 보세요.`,
      },
    ],
    now,
  );
}

/** 거절 알림 (요청자에게만) */
export function rejectNotifications(snapshot: ClubSnapshot, r: SwapRequest, now?: Date): Notification[] {
  return createNotifications(
    snapshot,
    [
      {
        to: r.from,
        date: r.fromDate,
        category: r.sheet,
        body: `${josa(r.to, "이/가")} ${formatNoticeDate(r.fromDate)} ↔ ${formatNoticeDate(r.toDate)} ${r.sheet} 교환을 거절했어요. 다른 날을 골라 보세요.`,
      },
    ],
    now,
  );
}

/**
 * 수락 → 두 칸 맞바꿈 + 요청자·대표 알림 (아직 시트에 안 씀).
 * 시트가 요청 때와 달라졌으면 ok:false.
 */
export function planSwapAccept(
  snapshot: ClubSnapshot,
  actor: Pick<DemoSession, "name">,
  r: SwapRequest,
  now?: Date,
): AgentAction {
  const fd = formatNoticeDate(r.fromDate);
  const td = formatNoticeDate(r.toDate);
  const summary = `${r.sheet} ${fd} ${r.from} ↔ ${td} ${r.to}`;
  const fail = (reason: string): AgentAction => ({
    type: "swap",
    ok: false,
    summary,
    reason,
    changedCells: [],
    notifications: [],
  });

  if (actor.name !== r.to) return fail("교환 요청은 받은 사람만 수락할 수 있어요.");
  if (r.status !== "대기") return fail(`이미 ${r.status}된 요청이에요.`);
  const board = findSwapBoard(snapshot, r.sheet);
  if (!board) return fail(`${r.sheet} 시트를 찾지 못했어요.`);
  if (assigneeOn(board, r.fromDate) !== r.from || assigneeOn(board, r.toDate) !== r.to) {
    return fail("그 사이 시트가 바뀌어서 교환하지 않았어요. 다시 요청해 주세요.");
  }

  const role = board.slots[0]?.role ?? "담당";
  const draft: AgentAction = {
    type: "swap",
    ok: true,
    summary,
    changedCells: [
      { category: r.sheet, date: r.fromDate, role, seq: null, before: r.from, after: r.to },
      { category: r.sheet, date: r.toDate, role, seq: null, before: r.to, after: r.from },
    ],
    notifications: [],
  };

  const after = applyActions(snapshot, [draft]);
  const leader = leaderName(snapshot);
  const requests = [
    {
      to: r.from,
      date: r.toDate,
      category: r.sheet,
      body: `${josa(r.to, "이/가")} 교환을 수락했어요. 이제 ${td} ${josa(r.sheet, "을/를")} 맡아 주세요. (${fd}은 ${r.to})`,
    },
  ];
  if (leader && leader !== r.from && leader !== r.to) {
    requests.push({
      to: leader,
      date: r.fromDate,
      category: r.sheet,
      body: `${r.sheet} 교환 알려드려요: ${fd} ${r.from} ↔ ${td} ${r.to} (두 사람 모두 허락)`,
    });
  }
  draft.notifications = createNotifications(after, requests, now);
  return draft;
}
