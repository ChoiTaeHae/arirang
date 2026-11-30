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
 */
import type { ActionProposal } from "@/lib/chat";
import type { AgentAction, Category, ClubSnapshot, DateString, DemoSession } from "@/lib/types";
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
  | { k: "apply"; c: Category; d?: DateString; dl?: string };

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

/* ------------------------------------------------------------ 확인 후 */

export interface ResolveInput {
  proposalId: string;
  /** 후보 목록 카드에서 고른 이름 */
  choice?: string;
}

/**
 * 확인이 오면 **최신 스냅샷**으로 실행할 AgentAction 을 다시 계산한다 (아직 시트에 쓰지 않음).
 * 실행은 호출한 쪽(/api/chat/confirm)이 executeAction / sendNotifications 로.
 */
export function resolveProposal(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: ResolveInput,
): { action: AgentAction; writesCells: boolean } | { error: string } {
  const plan = decodeProposalId(input.proposalId);
  if (!plan) return { error: "확인할 카드를 찾지 못했어요. 다시 요청해 주세요." };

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
  const sent = names.length ? `${joinAnd(names)}에게 알림을 보냈어요.` : "";
  const note = action.reason ? ` (${action.reason})` : "";
  if (action.changedCells.length) return `바꿨어요: **${action.summary}**. ${sent}${note}`.trim();
  return (sent || "완료했어요.") + note;
}
