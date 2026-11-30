/**
 * 빠진 자리 후보 목록 (규칙 기반) — listCandidates
 *
 * tasks.md 3.3 · requirements.md 1장 4
 *  - 후보 = 그 날짜에 그 역할로 '신청'(체크)한 사람 ∧ 그날 **어느 시트에도** 자리가 없는 사람
 *  - 빠지는 사람은 제외
 *  - 배치 횟수 적은 순(같으면 가나다순)으로 **나열만** 한다. 추천·1순위 표시 없음, 고르는 건 대표.
 *
 * 시트를 바꾸지 않는다. 대표가 고르면 assignDuty → (확인) → executeAction.
 */
import type { Category, ClubSnapshot, DateString } from "@/lib/types";
import { formatMonthDay } from "@/lib/date";
import { countAssignments, dutyLabel, findBoard, getDuties, roleLabel } from "./duties";
import { joinAnd, josa } from "./korean";

export interface CandidateInput {
  category: Category;
  date: DateString;
  /** 못 하게 된 사람 */
  name: string;
  /** 그날 두 자리 이상일 때 어느 자리인지 */
  role?: string;
  seq?: number | null;
}

export interface CandidateTarget {
  category: Category;
  date: DateString;
  role: string;
  seq: number | null;
  /** 지금 그 자리에 있는 사람 (= 빠지는 사람) */
  current: string;
}

/** 화면 약속(tasks.md 3.3)과 같은 모양 */
export interface Candidate {
  name: string;
  /** 이 시트에서 지금까지 배치된 횟수 */
  count: number;
}

export type CandidatesResult =
  | {
      ok: true;
      target: CandidateTarget;
      /** 배치 횟수 적은 순. 비어 있으면 ok:false 로 돌려줌 */
      candidates: Candidate[];
      /** 확인 카드 "과정 보기"용 사실 문장 (추천 문구 없음) */
      steps: string[];
    }
  | { ok: false; reason: string; suggestions?: string[] };

export function listCandidates(snapshot: ClubSnapshot, input: CandidateInput): CandidatesResult {
  const board = findBoard(snapshot, input.category);
  if (!board) return { ok: false, reason: `${input.category} 시트가 연결되어 있지 않아요.` };
  if (board.applications.length === 0) {
    return { ok: false, reason: `${input.category} 시트는 신청을 받지 않는 시트라 후보를 고를 수 없어요.` };
  }

  const md = formatMonthDay(input.date);
  const di = board.dates.indexOf(input.date);
  if (di < 0) {
    return {
      ok: false,
      reason: `${input.category} 시트에 ${md} 날짜가 없어요.`,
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
      suggestions: mine.map((d) => `${md} ${dutyLabel(snapshot, d)}`),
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
  const label = `${md} ${input.category} ${roleLabel(slot.role, slot.seq)}`;
  const target: CandidateTarget = {
    category: input.category,
    date: input.date,
    role: slot.role,
    seq: slot.seq,
    current: input.name,
  };

  const applicants = [
    ...new Set(
      board.applications.filter((a) => a.role === slot.role && a.available[di]).map((a) => a.name),
    ),
  ].filter((n) => n !== input.name);
  // 그날 어느 시트에든 자리가 있는 사람
  const busyToday = new Set(getDuties(snapshot, { date: input.date }).map((d) => d.name));
  const busy = applicants.filter((n) => busyToday.has(n));
  const counts = countAssignments(board);
  const candidates: Candidate[] = applicants
    .filter((n) => !busyToday.has(n))
    .map((name) => ({ name, count: counts[name] ?? 0 }))
    .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name, "ko"));

  if (candidates.length === 0) {
    return {
      ok: false,
      reason: `${md}에 ${josa(slot.role, "으로/로")} 신청한 사람 중 비어 있는 사람이 없어요.`,
    };
  }

  const steps = [
    `${input.category} 시트에서 ${josa(label, "이/가")} ${input.name}인 것을 확인했어요.`,
    `${md}에 ${josa(slot.role, "으로/로")} 신청한 사람은 ${josa(joinAnd(applicants), "이에요/예요")}.`,
  ];
  if (busy.length) steps.push(`${josa(joinAnd(busy), "은/는")} 그날 이미 다른 자리가 있어서 뺐어요.`);
  steps.push(
    `남은 사람의 지금까지 배치 횟수: ${candidates.map((c) => `${c.name} ${c.count}회`).join(", ")}.`,
  );

  return { ok: true, target, candidates, steps };
}

/** 후보 목록 확인 카드에 들어갈 문구 (lib/chat.ts ActionProposal 의 글자 부분 + candidates) */
export function candidateCard(result: Extract<CandidatesResult, { ok: true }>) {
  const { target, candidates, steps } = result;
  const md = formatMonthDay(target.date);
  const label = `${md} ${target.category} ${roleLabel(target.role, target.seq)}`;
  return {
    overview: `${target.category} 시트에서 **바꿀 수 있는 ${candidates.length}명**을 찾았어요`,
    steps,
    question: `${josa(label, "을/를")} 누구로 바꿀까요?`,
    context: `${josa(target.current, "이/가")} ${md} ${target.category}에 못 온다고 했어요.`,
    candidates,
  };
}
