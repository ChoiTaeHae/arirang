/**
 * 배치 변경 (규칙 기반) — planReassign / proposeReplacement
 *
 * "제안 먼저, 확인 후 실행" (docs/tasks.md 3.2)
 *  - proposeReplacement: 후보를 고르고 확인 카드에 들어갈 제안을 만든다. 시트를 바꾸지 않는다.
 *  - planReassign: 바꿀 칸과 보낼 알림을 미리 채운 AgentAction 을 만든다. 시트를 바꾸지 않는다.
 *  - 실제 기록은 사용자가 확인한 뒤 executeAction(./execute.ts)이 한다.
 */
import type { ActionProposal } from "@/lib/chat";
import type { AgentAction, Category, ClubSnapshot, DateString } from "@/lib/types";
import { applyActions } from "@/lib/changed-cells";
import { formatMonthDay } from "@/lib/date";
import { findBoard, roleLabel } from "./duties";
import { josa } from "./korean";
import { createNotifications } from "./notifications";
import { findReplacement, type ReplacementInput } from "./replacement";

export interface ReassignInput {
  category: Category;
  date: DateString;
  role: string;
  seq: number | null;
  /** 지금 그 자리에 있는 사람 (시트 값과 다르면 거절) */
  from: string;
  to: string;
}

function fail(summary: string, reason: string, suggestions?: string[]): AgentAction {
  return { type: "assign", ok: false, summary, reason, suggestions, changedCells: [], notifications: [] };
}

/** 바꿀 칸 + 새 담당자 알림을 미리 계산한 AgentAction (아직 시트에는 안 씀) */
export function planReassign(snapshot: ClubSnapshot, input: ReassignInput, now?: Date): AgentAction {
  const md = formatMonthDay(input.date);
  const label = `${md} ${input.category} ${roleLabel(input.role, input.seq)}`;
  const summary = `${label}: ${input.from} → ${input.to}`;

  const board = findBoard(snapshot, input.category);
  const di = board?.dates.indexOf(input.date) ?? -1;
  const slot = board?.slots.find((s) => s.role === input.role && s.seq === input.seq);
  if (!board || di < 0 || !slot) return fail(summary, `${label} 자리를 찾지 못했어요.`);

  const current = slot.assignees[di];
  if (current !== input.from) {
    return fail(
      summary,
      `${josa(label, "은/는")} 지금 ${josa(current ?? "빈칸", "이에요/예요")}. 시트가 먼저 바뀌었을 수 있어요.`,
    );
  }

  // 후보 규칙을 다시 확인: 신청했고, 그날 이 배치표에 자리가 없는 사람만
  const check = findReplacement(snapshot, {
    category: input.category,
    date: input.date,
    name: input.from,
    role: input.role,
    seq: input.seq,
  });
  if (!check.ok) return fail(summary, check.reason, check.suggestions);
  const rank = check.candidates.findIndex((c) => c.name === input.to);
  if (rank < 0) {
    return fail(
      summary,
      `${josa(input.to, "은/는")} ${md}에 ${josa(input.role, "으로/로")} 신청하지 않았거나 그날 이미 다른 자리가 있어요.`,
      check.candidates.map((c) => c.name),
    );
  }
  const cand = check.candidates[rank];

  const draft: AgentAction = {
    type: "assign",
    ok: true,
    summary,
    reason:
      `${josa(input.to, "은/는")} ${md}에 **${josa(input.role, "으로/로")} 신청했고** 그날 맡은 자리가 없어요. ` +
      `지금까지 배치 **${cand.count}회**${rank === 0 ? "로 가장 적어요" : "예요"}.`,
    changedCells: [
      {
        category: input.category,
        date: input.date,
        role: input.role,
        seq: input.seq,
        before: input.from,
        after: input.to,
      },
    ],
    notifications: [],
  };

  // 바뀐 뒤 스냅샷 기준으로 알림을 만들어야 같은 날 다른 시트 역할까지 묶인다
  const after = applyActions(snapshot, [draft]);
  draft.notifications = createNotifications(
    after,
    [{ to: input.to, date: input.date, note: `${input.from} 대신 들어가게 됐어요.` }],
    now,
  );
  return draft;
}

export type ProposeResult =
  | { ok: true; proposal: Omit<ActionProposal, "id">; remaining: string[] }
  | { ok: false; reason: string; suggestions?: string[] };

/**
 * "한별빛 12/8 찬양 못 한대" → 1순위 후보로 확인 카드 제안.
 * "다른 사람 고르기"면 앞에서 넘긴 사람을 exclude 에 넣어 다시 부른다.
 */
export function proposeReplacement(
  snapshot: ClubSnapshot,
  input: ReplacementInput,
  now?: Date,
): ProposeResult {
  const found = findReplacement(snapshot, input);
  if (!found.ok) return found;

  const { target, candidates, steps } = found;
  const md = formatMonthDay(target.date);
  const label = `${md} ${target.category} ${roleLabel(target.role, target.seq)}`;
  if (candidates.length === 0) {
    return {
      ok: false,
      reason: input.exclude?.length
        ? `${md}에 ${josa(target.role, "으로/로")} 신청한 사람 중에는 더 고를 사람이 없어요. 시트에서 직접 정해 주세요.`
        : `${md}에 ${josa(target.role, "으로/로")} 신청했고 그날 비어 있는 사람이 없어요. 시트에서 직접 정해 주세요.`,
    };
  }

  const pick = candidates[0];
  const action = planReassign(
    snapshot,
    { category: target.category, date: target.date, role: target.role, seq: target.seq, from: target.current, to: pick.name },
    now,
  );
  if (!action.ok) return { ok: false, reason: action.reason ?? "변경안을 만들지 못했어요.", suggestions: action.suggestions };

  const retry = (input.exclude?.length ?? 0) > 0;
  return {
    ok: true,
    remaining: candidates.slice(1).map((c) => c.name),
    proposal: {
      action,
      overview: retry
        ? `남은 후보 **${candidates.length}명**을 다시 확인했어요`
        : `${target.category} 배치표에서 **대체 가능한 ${candidates.length}명**을 비교했어요`,
      steps,
      question: `${josa(label, "을/를")} ${josa(pick.name, "으로/로")} 바꿀까요?`,
      context: retry
        ? `앞 후보 대신 다음 후보를 골랐어요.`
        : `${josa(target.current, "이/가")} ${md} ${target.category}에 못 온다고 했어요.`,
    },
  };
}
