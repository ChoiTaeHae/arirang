/**
 * 확인 카드(제안) 만들기와 확인 후 실행 — "제안 먼저, 확인 후 실행" (tasks.md 3.2)
 *
 * 서버는 제안을 따로 저장하지 않는다(별도 DB 없음). 대신 **제안 id 안에 무엇을 할지(종류·날짜·칸)를 담아 두고**,
 * 확인이 오면 시트를 다시 읽어 규칙 기반 함수로 처음부터 다시 계산한 뒤 실행한다.
 * 그래서 화면이 보낸 카드 내용을 그대로 믿지 않으며, 그 사이 시트가 바뀌었으면 실행하지 않는다.
 *
 * 제안 종류
 *  - assign : 빠진 자리 후보 목록 → 대표가 고름(choice) → assignDuty → executeAction
 *  - notify : 배치 알림 → sendNotifications
 *  - apply  : 신청 받기 알림 → sendNotifications
 *  - swap   : 날짜목록 교환 요청 → 교환요청 탭 '대기' 줄 + 상대에게 알림 (칸은 상대가 수락할 때 /api/swaps/[id] 에서)
 *  - sheet  : 날짜목록형 시트 생성 → 새시트파일에 탭 추가 + 연결된 시트에 한 줄 (lib/sheets/create.ts)
 */
import type { ActionProposal } from "@/lib/chat";
import type { AgentAction, Category, ClubSnapshot, DateString, DemoSession, NewSheet, SwapRequest } from "@/lib/types";
import { createSheetCard, planCreateSheet, type CreateSheetInput } from "./tools/create-sheet";
import { checkSwap, createSwapRequest, findSwapBoard } from "./tools/swap";
import { planReserve, type RoomInput } from "./tools/room";
import { formatNoticeDate } from "./tools/notifications";
import { formatMonthDay } from "@/lib/date";
import {
  assignDuty,
  assignmentNotifications,
  canAssign,
  candidateCard,
  findBoard,
  listCandidates,
  requestApplications,
  type CandidateInput,
} from "./tools";
import { joinAnd, josa } from "./tools/korean";

/* ------------------------------------------------------------ 제안 id */

export type ProposalPlan =
  | { k: "assign"; c: Category; d: DateString; r: string; s: number | null; f: string }
  | { k: "notify"; d: DateString; c?: Category }
  | { k: "apply"; c: Category; d?: DateString; dl?: string }
  | { k: "swap"; c: Category; fd: DateString; td: DateString }
  | { k: "sheet"; nm: string; c: Category; s: DateString; e: DateString; w: string[]; m?: string[] }
  | { k: "reserve"; dy: RoomInput["day"]; st: string; en?: string };

/** 계획을 id 로 (base64url JSON). 같은 제안이 여러 번 나와도 카드마다 다르게 끝에 난수 */
export function encodeProposalId(plan: ProposalPlan): string {
  const json = JSON.stringify({ ...plan, n: Math.random().toString(36).slice(2, 8) });
  return `p_${Buffer.from(json, "utf8").toString("base64url")}`;
}

export function decodeProposalId(id: string): ProposalPlan | null {
  if (!id.startsWith("p_")) return null;
  try {
    const plan = JSON.parse(Buffer.from(id.slice(2), "base64url").toString("utf8")) as ProposalPlan;
    return plan && typeof plan === "object" && "k" in plan ? plan : null;
  } catch {
    return null;
  }
}

/** 도구가 LLM·화면에 돌려주는 값: 제안(카드) 또는 거절 사유 */
export type ProposalResult = ActionProposal | { ok: false; reason: string; suggestions?: string[] };

const NO_PERMISSION = { ok: false as const, reason: "이 일은 대표나 임원만 할 수 있어요." };

/* ------------------------------------------------------------ 제안 만들기 */

/** 빠진 자리 → 후보 목록 카드 (action.changedCells[0] = 바꿀 칸, after = null) */
export function proposeCandidates(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: CandidateInput,
): ProposalResult {
  if (!canAssign(snapshot, actor)) return NO_PERMISSION;
  const result = listCandidates(snapshot, input);
  if (!result.ok) return result;
  const { target } = result;
  const card = candidateCard(result);
  return {
    id: encodeProposalId({ k: "assign", c: target.category, d: target.date, r: target.role, s: target.seq, f: target.current }),
    ...card,
    action: {
      type: "assign",
      ok: true,
      summary: `${formatMonthDay(target.date)} ${target.category}: ${target.current} 대신 들어갈 사람 고르기`,
      changedCells: [
        {
          category: target.category,
          date: target.date,
          role: target.role,
          seq: target.seq,
          before: target.current,
          after: null,
        },
      ],
      notifications: [],
    },
  };
}

/** 배치 알림 카드 — 그날 배치된 사람마다 1건 (같은 사람 같은 날은 묶음) */
export function proposeAssignmentNotice(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: { date: DateString; category?: Category },
): ProposalResult {
  if (!canAssign(snapshot, actor)) return NO_PERMISSION;
  if (input.category && !findBoard(snapshot, input.category)) {
    return { ok: false, reason: `${input.category} 시트가 연결되어 있지 않아요.` };
  }
  const notifications = assignmentNotifications(snapshot, input.date, { category: input.category });
  const md = formatMonthDay(input.date);
  const scope = input.category ? `${input.category} ` : "";
  if (notifications.length === 0) {
    return { ok: false, reason: `${md} ${scope}배치된 사람이 없어요.` };
  }
  const names = notifications.map((n) => n.to);
  return {
    id: encodeProposalId({ k: "notify", d: input.date, c: input.category }),
    overview: `${md} ${scope}배치를 읽어 **${names.length}명**에게 보낼 알림을 만들었어요`,
    steps: notifications.map((n) => n.content),
    question: `${md} ${scope}배치 알림을 ${names.length}명에게 보낼까요?`,
    context: `받는 사람: ${joinAnd(names)}`,
    action: {
      type: "notify",
      ok: true,
      summary: `${md} ${scope}배치 알림 ${names.length}건`,
      changedCells: [],
      notifications,
    },
  };
}

/** 신청 받기 카드 — 신청 탭에 있는 사람 전원 */
export function proposeApplications(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: { category: Category; date?: DateString; deadline?: string },
): ProposalResult {
  if (!canAssign(snapshot, actor)) return NO_PERMISSION;
  const r = requestApplications(snapshot, input);
  if (!r.ok) return r;
  const when = input.date ? `${formatMonthDay(input.date)} ` : "";
  return {
    id: encodeProposalId({ k: "apply", c: input.category, d: input.date, dl: input.deadline }),
    overview: `${input.category} 신청 탭에 있는 **${r.recipients.length}명**에게 보낼 알림을 만들었어요`,
    steps: [r.notifications[0]?.content ?? "", `받는 사람: ${joinAnd(r.recipients)}`].filter(Boolean),
    question: `${input.category} ${when}신청 받기 알림을 ${r.recipients.length}명에게 보낼까요?`,
    context: `${josa(input.category, "은/는")} 신청을 받은 뒤 대표가 배치해요.`,
    action: {
      type: "notify",
      ok: true,
      summary: `${input.category} ${when}신청 받기 알림 ${r.recipients.length}건`,
      changedCells: [],
      notifications: r.notifications,
    },
  };
}

/**
 * 날짜목록 교환 요청 카드 — 요청자는 대화하는 사람 본인, 상대 날짜는 요청자가 고른다.
 * action.changedCells 는 **상대가 수락하면** 바뀔 두 칸 미리보기. 확인하면 요청만 만들어지고 칸은 그대로.
 */
export function proposeSwap(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: { category: Category; fromDate: DateString; toDate: DateString },
  pending: SwapRequest[],
): ProposalResult {
  const check = checkSwap(snapshot, actor, input, pending);
  if (!check.ok) return check;
  const { from, to, board } = check;
  const fd = formatNoticeDate(input.fromDate);
  const td = formatNoticeDate(input.toDate);
  const role = board.slots[0]?.role ?? "담당";
  const { notifications } = createSwapRequest(snapshot, check, input);
  return {
    id: encodeProposalId({ k: "swap", c: input.category, fd: input.fromDate, td: input.toDate }),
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
}

/**
 * 날짜목록형 시트 생성 카드 — 날짜·첫 배치는 코드가 계산(create-sheet.ts), 확인하면 새 탭 + 연결된 시트 한 줄.
 * action.newSheet = 미리보기(시트 정보 + 날짜·이름 전부), changedCells·notifications 없음.
 */
export function proposeCreateSheet(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: CreateSheetInput,
): ProposalResult {
  const plan = planCreateSheet(snapshot, actor, input);
  if (!plan.ok) return plan;
  const { newSheet, members, weekdays, allMembers } = plan;
  return {
    id: encodeProposalId({
      k: "sheet",
      nm: newSheet.sheet.name, // "n" 은 encodeProposalId 의 난수 자리라 쓰지 않음
      c: newSheet.sheet.category,
      s: input.startDate,
      e: input.endDate,
      w: weekdays,
      ...(allMembers ? {} : { m: members }),
    }),
    ...createSheetCard(input, plan),
  };
}

/** 같은 시트가 교환 시트인지 (도구 입력 검사용) */
export function isSwapSheet(snapshot: ClubSnapshot, category: Category): boolean {
  return findSwapBoard(snapshot, category) !== null;
}

/**
 * 타임테이블 빈칸 예약 카드 — 예약자는 대화하는 사람 본인.
 * 칸이 하나라도 차 있으면 카드 대신 { ok:false, reason, suggestions(같은 날 빈 시간) }.
 */
export function proposeReserve(snapshot: ClubSnapshot, actor: DemoSession, input: RoomInput): ProposalResult {
  const action = planReserve(snapshot, actor, input);
  if (!action.ok) return { ok: false, reason: action.reason ?? "예약할 수 없어요.", suggestions: action.suggestions };
  const room = snapshot.room!;
  const first = action.changedCells[0];
  const last = action.changedCells[action.changedCells.length - 1];
  const end = action.summary.match(/~(\d{2}:\d{2})/)?.[1] ?? "";
  return {
    id: encodeProposalId({ k: "reserve", dy: input.day, st: input.start, en: input.end }),
    overview: `${room.label} ${room.sheet.category} **${first.day} ${first.time}~${end}** 칸이 모두 비어 있어요`,
    steps: [
      `${room.sheet.category} 타임테이블(${room.label})에서 ${first.day}요일 ${first.time}~${end} 칸 ${action.changedCells.length}개를 확인했어요. 모두 비어 있어요.`,
      `예약하면 30분 칸마다 ${actor.name} 이름을 적어요 (셀 병합 안 함, 다른 칸은 그대로).`,
      `${last.time} 칸까지 적어요.`,
    ],
    question: `${first.day}요일 ${first.time}~${end} ${josa(room.sheet.category, "을/를")} ${actor.name} 이름으로 예약할까요?`,
    context: `${actor.name}님이 ${first.day}요일 ${first.time}~${end} 예약을 부탁했어요.`,
    action,
  };
}

/* ------------------------------------------------------------ 확인 후 */

export interface ResolveInput {
  proposalId: string;
  /** 후보 목록 카드에서 고른 이름 */
  choice?: string;
}

export type Resolved =
  | {
      action: AgentAction;
      /** true: 칸을 바꿈(executeAction) / false: 알림만(sendNotifications) */
      writesCells: boolean;
      /** 교환 요청이면 교환요청 탭에 추가할 줄 */
      swapRequest?: SwapRequest;
      /** 시트 생성이면 만들 시트 (새시트파일에 탭 추가 + 연결된 시트 한 줄) */
      newSheet?: NewSheet;
    }
  | { error: string };

/**
 * 확인이 오면 **최신 스냅샷**으로 실행할 AgentAction 을 다시 계산한다 (아직 시트에 쓰지 않음).
 * 실행은 호출한 쪽(/api/chat/confirm)이 executeAction / sendNotifications 로.
 * pending = 교환요청 탭의 '대기' 요청 (교환 요청 확인 때 겹침 검사용)
 */
export function resolveProposal(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: ResolveInput,
  pending: SwapRequest[] = [],
): Resolved {
  const plan = decodeProposalId(input.proposalId);
  if (!plan) return { error: "확인할 카드를 찾지 못했어요. 다시 요청해 주세요." };

  if (plan.k === "reserve") {
    // 그 사이 누가 먼저 예약했으면 planReserve 가 ok:false (실행 안 함)
    return { action: planReserve(snapshot, actor, { day: plan.dy, start: plan.st, end: plan.en }), writesCells: true };
  }

  if (plan.k === "swap") {
    const swapInput = { category: plan.c, fromDate: plan.fd, toDate: plan.td };
    const check = checkSwap(snapshot, actor, swapInput, pending);
    if (!check.ok) {
      return {
        action: { type: "swap", ok: false, summary: "교환 요청", reason: check.reason, changedCells: [], notifications: [] },
        writesCells: false,
      };
    }
    const { request, notifications } = createSwapRequest(snapshot, check, swapInput);
    return {
      action: {
        type: "swap",
        ok: true,
        summary: `${plan.c} ${formatNoticeDate(plan.fd)} ${request.from} ↔ ${formatNoticeDate(plan.td)} ${request.to} 교환 요청`,
        changedCells: [], // 칸은 상대가 수락할 때 바뀜
        notifications,
      },
      writesCells: false,
      swapRequest: request,
    };
  }

  if (plan.k === "sheet") {
    const p = proposeCreateSheet(snapshot, actor, {
      name: plan.nm,
      category: plan.c,
      startDate: plan.s,
      endDate: plan.e,
      weekdays: plan.w,
      members: plan.m,
    });
    if ("ok" in p) {
      return {
        action: { type: "createSheet", ok: false, summary: `${plan.nm} 시트 만들기`, reason: p.reason, changedCells: [], notifications: [] },
        writesCells: false,
      };
    }
    return { action: p.action, writesCells: false, newSheet: p.action.newSheet };
  }

  if (plan.k === "assign") {
    if (!input.choice) return { error: "바꿀 사람을 골라 주세요." };
    const action = assignDuty(snapshot, actor, {
      category: plan.c,
      date: plan.d,
      role: plan.r,
      seq: plan.s,
      from: plan.f,
      to: input.choice,
    });
    return { action, writesCells: true };
  }

  if (plan.k === "notify") {
    const p = proposeAssignmentNotice(snapshot, actor, { date: plan.d, category: plan.c });
    if ("ok" in p) return { error: p.reason };
    return { action: p.action, writesCells: false };
  }

  const p = proposeApplications(snapshot, actor, { category: plan.c, date: plan.d, deadline: plan.dl });
  if ("ok" in p) return { error: p.reason };
  return { action: p.action, writesCells: false };
}

/** 실행 결과를 채팅에 보여 줄 한 줄 */
export function appliedReply(action: AgentAction): string {
  if (!action.ok) return action.reason ?? "실행하지 못했어요.";
  const names = [...new Set(action.notifications.map((n) => n.to))];
  if (action.type === "createSheet" && action.newSheet) {
    const { name, category } = action.newSheet.sheet;
    return `**${name}** 시트를 만들었어요. 시트 패널의 **${category}** 탭에서 볼 수 있어요.`;
  }
  if (action.type === "swap" && action.changedCells.length === 0) {
    return `${joinAnd(names)}에게 교환 요청을 보냈어요. 수락하면 날짜가 바뀌고 알려 드릴게요.`;
  }
  const sent = names.length ? `${joinAnd(names)}에게 알림을 보냈어요.` : "";
  const note = action.reason ? ` (${action.reason})` : "";
  if (action.type === "reserve" && action.changedCells.length) return `예약했어요: **${action.summary}**.${note}`;
  if (action.changedCells.length) return `바꿨어요: **${action.summary}**. ${sent}${note}`.trim();
  return (sent || "완료했어요.") + note;
}
