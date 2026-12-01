/**
 * 시트 생성 (규칙 기반) — 날짜목록형만 (tasks.md 3.6, CLAUDE.md 4장 ⑧)
 *
 * LLM은 설정값만 뽑는다(이름, 짧은 이름, 기간, 요일, 대상). 날짜 목록과 첫 배치는 여기서 코드가 만든다:
 *  - 날짜 = 시작일~종료일 중 고른 요일 (0일이거나 62일을 넘으면 거절)
 *  - 배치 = 대상 부원을 순서대로 돌려 가며 한 날짜에 한 명 (전체면 `부원` 탭 순서, 이름 목록이면 말한 순서)
 *  - 만들 수 있는 사람 = 대표·임원 (canAssign)
 *
 * 여기 함수들은 계산만 한다. 구글 시트에 탭을 만들고 연결된 시트에 한 줄 추가하는 것은 lib/sheets/create.ts.
 */
import type { ActionProposal } from "@/lib/chat";
import type { ClubSnapshot, DateString, DemoSession, NewSheet } from "@/lib/types";
import { formatMonthDay, mondayOf, parseDate, referenceDate, toDateString, weekdayOf } from "@/lib/date";
import { linkedSheetsOf } from "@/lib/linked-sheets";
import { canAssign } from "./assign";
import { findMember } from "./members";
import { joinAnd, josa } from "./korean";

/** 고를 수 있는 요일 (월요일 시작 순서) */
export const SHEET_WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;
export type SheetWeekday = (typeof SHEET_WEEKDAYS)[number];

/** 한 번에 만들 수 있는 날짜 수 */
export const MAX_SHEET_DAYS = 62;
/** 날짜를 세어 볼 최대 기간 (이보다 길면 세지 않고 거절) */
const MAX_SPAN_DAYS = 400;

export interface CreateSheetInput {
  /** 시트 이름 = 패널 제목 = 새 탭 이름 ("청소 당번표") */
  name: string;
  /** 짧은 이름 = 화면 탭·알림 분류 (연결된 시트 `관련`, "청소") */
  category: string;
  startDate: DateString;
  endDate: DateString;
  weekdays: string[];
  /** 돌아가며 맡을 사람. 비었거나 없으면 부원 전체 */
  members?: string[];
}

export type CreateSheetPlan =
  | { ok: true; newSheet: NewSheet; members: string[]; weekdays: SheetWeekday[]; allMembers: boolean }
  | { ok: false; reason: string; suggestions?: string[] };

/** 요일 목록 → 월요일 시작 순서, 중복 없이. 모르는 글자는 뺌 */
export function normalizeWeekdays(weekdays: string[]): SheetWeekday[] {
  const set = new Set(weekdays.map((w) => w.trim().slice(0, 1)));
  return SHEET_WEEKDAYS.filter((w) => set.has(w));
}

/** 시작일~종료일(포함) 중 고른 요일의 날짜. 기간이 너무 길면 null */
export function sheetDates(startDate: DateString, endDate: DateString, weekdays: SheetWeekday[]): DateString[] | null {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  const span = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  if (span > MAX_SPAN_DAYS) return null;
  const dates: DateString[] = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const date = toDateString(d);
    if ((weekdays as readonly string[]).includes(weekdayOf(date))) dates.push(date);
  }
  return dates;
}

/** 사람을 순서대로 돌려 가며 날짜마다 한 명 */
export function rotateMembers(dates: DateString[], members: string[]): { date: DateString; name: string }[] {
  return dates.map((date, i) => ({ date, name: members[i % members.length] }));
}

/** ["월","화","수","목"] → "월~목", ["월","수","금"] → "월·수·금" */
export function describeWeekdays(weekdays: SheetWeekday[]): string {
  const idx = weekdays.map((w) => SHEET_WEEKDAYS.indexOf(w));
  const consecutive = idx.length >= 3 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  return consecutive ? `${weekdays[0]}~${weekdays[weekdays.length - 1]}` : weekdays.join("·");
}

/** 기간 → "12월"(한 달 전체) / "12/3~12/20" */
export function describePeriod(startDate: DateString, endDate: DateString): string {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === 1 &&
    end.getDate() === lastDay
  ) {
    return `${start.getMonth() + 1}월`;
  }
  return `${formatMonthDay(startDate)}~${formatMonthDay(endDate)}`;
}

/** 대상 이름들 → 부원 이름 (조사·일부 이름도 findMember 로). 못 찾은 이름은 unknown 에 */
function resolveMembers(snapshot: ClubSnapshot, names: string[]): { names: string[]; unknown: string[] } {
  const found: string[] = [];
  const unknown: string[] = [];
  for (const raw of names) {
    const q = raw.trim();
    if (!q) continue;
    const exact = snapshot.members.find((m) => m.name === q);
    const member = exact ?? findMember(snapshot, q).member;
    if (!member) unknown.push(q);
    else if (!found.includes(member.name)) found.push(member.name);
  }
  return { names: found, unknown };
}

/**
 * 시트를 만들 수 있는지 검사하고, 날짜·첫 배치를 계산한다 (아직 시트에 안 씀).
 * 거절: 대표·임원 아님 / 이름·짧은 이름이 이미 연결된 시트와 겹침 / 날짜 0일 또는 62일 초과 / 없는 부원
 */
export function planCreateSheet(
  snapshot: ClubSnapshot,
  actor: Pick<DemoSession, "memberId" | "permission">,
  input: CreateSheetInput,
): CreateSheetPlan {
  if (!canAssign(snapshot, actor)) return { ok: false, reason: "시트는 대표나 임원만 만들 수 있어요." };

  const name = input.name.trim();
  const category = input.category.trim();
  if (!name || !category) return { ok: false, reason: "시트 이름과 짧은 이름이 필요해요." };
  const linked = linkedSheetsOf(snapshot);
  if (linked.some((s) => s.name === name || s.category === name)) {
    return { ok: false, reason: `'${name}' 시트가 이미 연결되어 있어요. 다른 이름을 정해 주세요.` };
  }
  if (linked.some((s) => s.category === category || s.name === category)) {
    const topic = josa(category, "은/는").slice(category.length);
    return {
      ok: false,
      reason: `짧은 이름 '${category}'${topic} 이미 다른 시트가 쓰고 있어요. 다른 짧은 이름을 정해 주세요.`,
      suggestions: linked.map((s) => s.category),
    };
  }

  const weekdays = normalizeWeekdays(input.weekdays);
  if (weekdays.length === 0) return { ok: false, reason: "어느 요일에 할지 알려 주세요." };
  if (input.endDate < input.startDate) return { ok: false, reason: "끝나는 날이 시작하는 날보다 빨라요." };
  // 시트에 연도를 적지 않으므로 읽을 때와 같은 기준 연도(시연기준일, read.ts baseYearOf)에서 시작해야 한다
  const baseYear = Number(referenceDate(snapshot.settings.demoDate).slice(0, 4));
  if (Number(input.startDate.slice(0, 4)) !== baseYear) {
    return { ok: false, reason: `시작하는 날은 ${baseYear}년 안에서 골라 주세요.` };
  }

  const dates = sheetDates(input.startDate, input.endDate, weekdays);
  const period = `${formatMonthDay(input.startDate)}~${formatMonthDay(input.endDate)}`;
  if (dates === null || dates.length > MAX_SHEET_DAYS) {
    const count = dates ? ` (지금 ${dates.length}일)` : "";
    return { ok: false, reason: `한 번에 ${MAX_SHEET_DAYS}일까지만 만들 수 있어요${count}. 기간을 줄여 주세요.` };
  }
  if (dates.length === 0) {
    return { ok: false, reason: `${period}에는 ${describeWeekdays(weekdays)}요일 날짜가 없어요.` };
  }

  const allMembers = !input.members || input.members.every((n) => !n.trim());
  let members: string[];
  if (allMembers) {
    members = snapshot.members.map((m) => m.name);
  } else {
    const r = resolveMembers(snapshot, input.members!);
    if (r.unknown.length) {
      return {
        ok: false,
        reason: `부원 목록에 없는 이름이 있어요: ${joinAnd(r.unknown)}`,
        suggestions: snapshot.members.map((m) => m.name),
      };
    }
    members = r.names;
  }
  if (members.length === 0) return { ok: false, reason: "돌아가며 맡을 사람이 없어요." };

  return {
    ok: true,
    members,
    weekdays,
    allMembers,
    newSheet: {
      sheet: {
        name,
        kind: "날짜목록",
        mode: "당사자 교환",
        sheetId: snapshot.settings.newSheetFileId ?? "",
        category,
        tab: name,
      },
      items: rotateMembers(dates, members),
      url: "",
    },
  };
}

/* ------------------------------------------------ 확인 카드 문구 */

/**
 * 시트 생성 확인 카드 (id 빼고). 서버(proposals.ts)와 가짜 모드(lib/mock/chat.ts)가 같이 쓴다.
 * action.newSheet = 미리보기(시트 정보 + 날짜·이름 전부), changedCells·notifications 없음.
 */
export function createSheetCard(
  input: Pick<CreateSheetInput, "startDate" | "endDate">,
  plan: Extract<CreateSheetPlan, { ok: true }>,
): Omit<ActionProposal, "id"> {
  const { newSheet, members, weekdays, allMembers } = plan;
  const { name, category } = newSheet.sheet;
  const days = newSheet.items.length;
  const period = describePeriod(input.startDate, input.endDate);
  const wd = describeWeekdays(weekdays);
  return {
    overview: `**${period} ${wd} ${days}일**, 하루 한 명씩 돌아가며 배치해요`,
    steps: [
      `${formatMonthDay(input.startDate)}~${formatMonthDay(input.endDate)} 중 ${wd}요일 ${days}일을 골랐어요.`,
      allMembers
        ? `부원 ${members.length}명을 부원 목록 순서대로 돌아가며 배치했어요.`
        : `${joinAnd(members)} ${members.length}명을 말한 순서대로 돌아가며 배치했어요.`,
      `확인하면 '${name}' 탭을 만들고 연결된 시트에 '${category}'${josa(category, "으로/로").slice(category.length)} 추가해요.`,
      "날짜를 바꾸고 싶은 사람은 교환 요청으로 상대와 바꿔요.",
    ],
    question: `${name} 시트를 만들까요?`,
    context: `종류: ${newSheet.sheet.kind} · 바꾸는 방식: ${newSheet.sheet.mode}`,
    action: {
      type: "createSheet",
      ok: true,
      summary: `${name} 시트 만들기 (${period} ${wd} ${days}일)`,
      changedCells: [],
      notifications: [],
      newSheet,
    },
  };
}

/* ------------------------------------------------ 시트에 쓸 값 (날짜목록 형식) */

/**
 * 날짜목록 형식의 값 (data-schema.md 2장, 아침묵상과 같은 모양):
 *   A = 그 달 첫 줄에만 "12월 청소 당번표" / B = "8 화" (일 + 요일) / C = 이름. 머리글 줄 없음.
 * 연도는 적지 않는다 — 읽을 때 시연기준일 연도에서 시작해 월이 작아지면 다음 해 (read.ts createYearResolver)
 */
export function dateListValues(newSheet: Pick<NewSheet, "sheet" | "items">): string[][] {
  let prevMonth: number | null = null;
  return newSheet.items.map(({ date, name }) => {
    const d = parseDate(date);
    const month = d.getMonth() + 1;
    const label = month !== prevMonth ? `${month}월 ${newSheet.sheet.name}` : "";
    prevMonth = month;
    return [label, `${d.getDate()} ${weekdayOf(date)}`, name];
  });
}

/** 새 주(월요일 시작)가 시작되는 줄 번호 (0부터, 첫 줄 제외) — 주마다 위 테두리 */
export function weekStartRows(items: { date: DateString }[]): number[] {
  const rows: number[] = [];
  items.forEach((item, i) => {
    if (i > 0 && mondayOf(item.date) !== mondayOf(items[i - 1].date)) rows.push(i);
  });
  return rows;
}
