/**
 * 대신할 사람 찾기 (규칙 기반) — findReplacement
 *
 * 순위 규칙 (docs/data-schema.md 찬양팀 섬김 · docs/tasks.md 4장 시나리오)
 *  1. 그 날짜에 그 역할로 '신청'(체크)한 사람만 후보
 *  2. 빠지는 사람, 이미 제안했다가 넘긴 사람(exclude)은 제외
 *  3. 같은 날 같은 배치표에 이미 자리가 있는 사람은 제외 (한 사람 두 자리 금지)
 *  4. 배치 횟수가 적은 사람 먼저, 같으면 이름 가나다순
 *
 * 시트를 바꾸지 않는다. 실제 변경은 planReassign → (사용자 확인) → executeAction.
 */
import type { Category, ClubSnapshot, DateString } from "@/lib/types";
import { formatMonthDay } from "@/lib/date";
import { josa, joinAnd } from "./korean";
import { countAssignments, dutyLabel, findBoard, getDuties, roleLabel, type Duty } from "./duties";

export interface ReplacementInput {
  category: Category;
  date: DateString;
  /** 못 하게 된 사람 */
  name: string;
  /** 그날 두 자리 이상일 때 어느 자리인지 */
  role?: string;
  seq?: number | null;
  /** 이미 제안했다가 "다른 사람 고르기"로 넘긴 사람들 */
  exclude?: string[];
}

export interface ReplacementTarget {
  category: Category;
  date: DateString;
  role: string;
  seq: number | null;
  current: string;
}

export interface ReplacementCandidate {
  name: string;
  /** 이 배치표에서 지금까지 배치된 횟수 */
  count: number;
  /** 같은 날 다른 시트에서 맡은 역할 (참고용, 후보에서 빼지는 않음) */
  otherDuties: Duty[];
}

export type ReplacementResult =
  | {
      ok: true;
      target: ReplacementTarget;
      /** 1순위부터. 비어 있을 수 있음 (신청자가 없을 때) */
      candidates: ReplacementCandidate[];
      /** 과정 설명 — 확인 카드 "과정 보기"에 그대로 씀 */
      steps: string[];
    }
  | { ok: false; reason: string; suggestions?: string[] };

export function findReplacement(snapshot: ClubSnapshot, input: ReplacementInput): ReplacementResult {
  const board = findBoard(snapshot, input.category);
  if (!board) return { ok: false, reason: `${input.category} 배치표가 연결되어 있지 않아요.` };

  const md = formatMonthDay(input.date);
  const di = board.dates.indexOf(input.date);
  if (di < 0) {
    return {
      ok: false,
      reason: `${input.category} 배치표에 ${md} 날짜가 없어요.`,
      suggestions: board.dates.map(formatMonthDay),
    };
  }

  const slots = board.slots.filter(
    (s) =>
      s.assignees[di] === input.name &&
      (input.role === undefined || s.role === input.role) &&
      (input.seq === undefined || s.seq === input.seq),
  );
  if (slots.length === 0) {
    const mine = getDuties(snapshot, { date: input.date, name: input.name });
    return {
      ok: false,
      reason: `${md} ${input.category}에서 ${josa(input.name, "이/가")} 맡은 자리를 찾지 못했어요.`,
      suggestions: mine.map((d) => `${md} ${dutyLabel(d)}`),
    };
  }
  if (slots.length > 1) {
    return {
      ok: false,
      reason: `${josa(input.name, "은/는")} ${md} ${input.category}에서 자리가 ${slots.length}개예요. 어느 자리인지 알려 주세요.`,
      suggestions: slots.map((s) => roleLabel(s.role, s.seq)),
    };
  }

  const slot = slots[0];
  const target: ReplacementTarget = {
    category: input.category,
    date: input.date,
    role: slot.role,
    seq: slot.seq,
    current: input.name,
  };
  const exclude = new Set(input.exclude ?? []);
  const assignedToday = new Set(board.slots.map((s) => s.assignees[di]).filter(Boolean) as string[]);
  const counts = countAssignments(board);

  const applicants = [
    ...new Set(
      board.applications.filter((a) => a.role === slot.role && a.available[di]).map((a) => a.name),
    ),
  ].filter((n) => n !== input.name);

  const busy = applicants.filter((n) => assignedToday.has(n));
  const skipped = applicants.filter((n) => exclude.has(n));
  const candidates: ReplacementCandidate[] = applicants
    .filter((n) => !assignedToday.has(n) && !exclude.has(n))
    .map((name) => ({
      name,
      count: counts[name] ?? 0,
      otherDuties: getDuties(snapshot, { date: input.date, name }).filter(
        (d) => d.category !== input.category,
      ),
    }))
    .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name, "ko"));

  const label = `${md} ${input.category} ${roleLabel(slot.role, slot.seq)}`;
  const steps = [
    `${input.category} 배치표에서 ${josa(label, "이/가")} ${input.name}인 것을 확인했어요.`,
    applicants.length
      ? `${md}에 ${josa(slot.role, "으로/로")} 신청한 사람은 ${josa(joinAnd(applicants), "이에요/예요")}.`
      : `${md}에 ${josa(slot.role, "으로/로")} 신청한 사람이 없어요.`,
  ];
  if (busy.length) steps.push(`${josa(joinAnd(busy), "은/는")} 그날 이미 다른 자리를 맡고 있어서 뺐어요.`);
  if (skipped.length) steps.push(`앞에서 넘긴 ${josa(joinAnd(skipped), "은/는")} 뺐어요.`);
  if (candidates.length) {
    steps.push(
      `지금까지 배치 횟수를 비교했어요. ${josa(candidates.map((c) => `${c.name} ${c.count}회`).join(", "), "이에요/예요")}.`,
    );
  }

  return { ok: true, target, candidates, steps };
}
