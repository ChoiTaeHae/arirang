/**
 * 대표가 고른 사람으로 칸 변경 (규칙 기반) — assignDuty
 *
 * "제안 먼저, 확인 후 실행" (tasks.md 3.2·3.3)
 *  - listCandidates 로 목록을 보여 주고, 대표가 한 명을 고르면 이 함수가
 *    바꿀 칸과 보낼 알림을 미리 채운 AgentAction 을 만든다. **시트는 아직 안 바꾼다.**
 *  - 실제 기록은 확인 후 executeAction(./execute.ts).
 *  - 대표(직책) 또는 임원만 할 수 있다.
 *  - 빠진 사람에게는 알림을 보내지 않는다 (requirements.md 1장 4).
 */
import type { AgentAction, Category, ClubSnapshot, DateString, DemoSession } from "@/lib/types";
import { applyActions } from "@/lib/changed-cells";
import { formatMonthDay } from "@/lib/date";
import { findBoard, roleLabel } from "./duties";
import { josa } from "./korean";
import { createNotifications } from "./notifications";
import { listCandidates } from "./candidates";

export interface AssignInput {
  category: Category;
  date: DateString;
  role: string;
  seq: number | null;
  /** 지금 그 자리에 있는 사람 (시트 값과 다르면 거절) */
  from: string;
  /** 대표가 고른 사람 */
  to: string;
}

/** 배치를 바꿀 수 있는 사람인지: 직책 대표 또는 권한 임원 */
export function canAssign(snapshot: ClubSnapshot, actor: Pick<DemoSession, "memberId" | "permission">): boolean {
  const member = snapshot.members.find((m) => m.id === actor.memberId);
  return member?.position === "대표" || (member?.permission ?? actor.permission) === "임원";
}

function fail(summary: string, reason: string, suggestions?: string[]): AgentAction {
  return { type: "assign", ok: false, summary, reason, suggestions, changedCells: [], notifications: [] };
}

export function assignDuty(
  snapshot: ClubSnapshot,
  actor: Pick<DemoSession, "memberId" | "permission">,
  input: AssignInput,
  now?: Date,
): AgentAction {
  const md = formatMonthDay(input.date);
  const label = `${md} ${input.category} ${roleLabel(input.role, input.seq)}`;
  const summary = `${label}: ${input.from} → ${input.to}`;

  if (!canAssign(snapshot, actor)) return fail(summary, "배치는 대표나 임원만 바꿀 수 있어요.");

  const board = findBoard(snapshot, input.category);
  const di = board?.dates.indexOf(input.date) ?? -1;
  const slot = board?.slots.find((s) => s.role === input.role && s.seq === input.seq);
  if (!board || di < 0 || !slot) return fail(summary, `${label} 자리를 찾지 못했어요.`);

  const current = slot.assignees[di] ?? null;
  if (current !== input.from) {
    return fail(
      summary,
      `${josa(label, "은/는")} 지금 ${josa(current ?? "빈칸", "이에요/예요")}. 시트가 먼저 바뀌었을 수 있어요.`,
    );
  }

  // 대표가 고른 사람도 규칙(그날 그 역할 신청 ∧ 그날 자리 없음)을 지키는지 다시 확인
  const check = listCandidates(snapshot, {
    category: input.category,
    date: input.date,
    name: input.from,
    role: input.role,
    seq: input.seq,
  });
  if (!check.ok) return fail(summary, check.reason, check.suggestions);
  if (!check.candidates.some((c) => c.name === input.to)) {
    return fail(
      summary,
      `${josa(input.to, "은/는")} ${md}에 ${josa(input.role, "으로/로")} 신청하지 않았거나 그날 이미 다른 자리가 있어요.`,
      check.candidates.map((c) => c.name),
    );
  }

  const draft: AgentAction = {
    type: "assign",
    ok: true,
    summary,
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
