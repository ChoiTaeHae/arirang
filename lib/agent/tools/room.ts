/**
 * 타임테이블 빈칸 예약 (규칙 기반) — checkRoom / planReserve (기능 ②, T8)
 *
 * 실제 운영 규칙 (requirements.md 3장, data-schema.md 3장)
 *  - 30분 단위 칸. 셀 병합 금지 → 칸마다 이름을 적는다
 *  - 요청 시간의 칸이 **모두 비어 있을 때만** 예약. 이름이든 행사명이든 하나라도 차 있으면 거절하고 같은 날 빈 시간을 알려 준다
 *  - 미리 적힌 칸은 건드리지 않는다
 *
 * 스냅샷의 room(현재 주차 타임테이블)만 보고 계산한다. 시트 기록은 확인 후 executeAction → writeRoomCells.
 * 시트 이름으로 분기하지 않는다(타임테이블은 snapshot.room 하나).
 */
import type { AgentAction, ClubSnapshot, DemoSession, RoomWeek, TimeString, Weekday } from "@/lib/types";
import { referenceDate, weekdayOf } from "@/lib/date";
import { josa } from "./korean";

export const SLOT_MINUTES = 30;

function toMinutes(t: TimeString): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function toTime(min: number): TimeString {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** "9:00" → "09:00" (형식이 아니면 null) */
export function normalizeTime(t: string): TimeString | null {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return toTime(h * 60 + mm);
}

/** 그 요일 칸 상태: [{ time, who }] (who = null 이면 빈칸) */
function dayColumn(room: RoomWeek, day: Weekday): { time: TimeString; who: string | null }[] | null {
  const d = room.days.indexOf(day);
  if (d < 0) return null;
  return room.times.map((time, t) => ({ time, who: room.cells[t]?.[d] ?? null }));
}

/** 같은 날 연속으로 빈 시간대 ["09:00~10:30", …] */
export function freeBlocks(room: RoomWeek, day: Weekday): { start: TimeString; end: TimeString; minutes: number }[] {
  const col = dayColumn(room, day) ?? [];
  const blocks: { start: TimeString; end: TimeString; minutes: number }[] = [];
  let start: number | null = null;
  col.forEach(({ time, who }, i) => {
    const m = toMinutes(time);
    if (!who && start === null) start = m;
    const lastFree = !who && (i === col.length - 1 || col[i + 1].who);
    if (lastFree && start !== null) {
      const end = m + SLOT_MINUTES;
      blocks.push({ start: toTime(start), end: toTime(end), minutes: end - start });
      start = null;
    }
  });
  return blocks;
}

/** 같은 일정끼리 묶기: [{ who, start, end }] (예: 장하늘 15:30~16:30) */
function busyRuns(col: { time: TimeString; who: string | null }[]): { who: string; start: TimeString; end: TimeString }[] {
  const runs: { who: string; start: TimeString; end: TimeString }[] = [];
  for (const { time, who } of col) {
    if (!who) continue;
    const last = runs[runs.length - 1];
    if (last && last.who === who && last.end === time) last.end = toTime(toMinutes(time) + SLOT_MINUTES);
    else runs.push({ who, start: time, end: toTime(toMinutes(time) + SLOT_MINUTES) });
  }
  return runs;
}

export interface RoomInput {
  day: Weekday;
  start: string; // "15:00"
  end?: string; // "16:00" (포함하지 않음). 없으면 start 부터 30분
}

type Range = { day: Weekday; start: TimeString; end: TimeString; times: TimeString[] };

/** 입력 검사 → 예약할 칸들. 실패하면 사유 */
function resolveRange(room: RoomWeek, input: RoomInput): Range | { reason: string } {
  if (!room.days.includes(input.day)) return { reason: `${room.sheet.category} 타임테이블에 ${input.day}요일이 없어요.` };
  const start = normalizeTime(input.start);
  const end = input.end ? normalizeTime(input.end) : start && toTime(toMinutes(start) + SLOT_MINUTES);
  if (!start || !end) return { reason: "시간은 '15:00'처럼 30분 단위로 알려 주세요." };
  if (toMinutes(start) % SLOT_MINUTES || toMinutes(end) % SLOT_MINUTES) {
    return { reason: "동방은 30분 단위(정각·30분)로만 예약할 수 있어요." };
  }
  if (toMinutes(end) <= toMinutes(start)) return { reason: "끝나는 시간이 시작 시간보다 뒤여야 해요." };
  const first = room.times[0];
  const lastEnd = toTime(toMinutes(room.times[room.times.length - 1]) + SLOT_MINUTES);
  if (!room.times.includes(start) || toMinutes(end) > toMinutes(lastEnd)) {
    return { reason: `동방은 ${first}부터 ${lastEnd}까지만 예약할 수 있어요.` };
  }
  const times = room.times.filter((t) => toMinutes(t) >= toMinutes(start) && toMinutes(t) < toMinutes(end));
  return { day: input.day, start, end, times };
}

export type RoomCheck =
  | {
      ok: true;
      label: string;
      day: Weekday;
      /** 물어본 시간이 있으면: 모두 비었는지 */
      requested?: { start: TimeString; end: TimeString; free: boolean };
      /** 그날 예약·행사 (같은 일정끼리 묶음) */
      busy: { who: string; start: TimeString; end: TimeString }[];
      /** 그날 빈 시간대 */
      free: string[];
    }
  | { ok: false; reason: string };

/** "목요일 3시 동방 비어?" — 조회만 */
export function checkRoom(snapshot: ClubSnapshot, input: { day: Weekday; start?: string; end?: string }): RoomCheck {
  const room = snapshot.room;
  if (!room) return { ok: false, reason: "타임테이블 시트가 연결되어 있지 않아요." };
  const col = dayColumn(room, input.day);
  if (!col) return { ok: false, reason: `${room.sheet.category} 타임테이블에 ${input.day}요일이 없어요.` };

  let requested: { start: TimeString; end: TimeString; free: boolean } | undefined;
  if (input.start) {
    const range = resolveRange(room, { day: input.day, start: input.start, end: input.end });
    if ("reason" in range) return { ok: false, reason: range.reason };
    const free = range.times.every((t) => !col.find((c) => c.time === t)?.who);
    requested = { start: range.start, end: range.end, free };
  }
  return {
    ok: true,
    label: room.label,
    day: input.day,
    requested,
    busy: busyRuns(col),
    free: freeBlocks(room, input.day).map((b) => `${b.start}~${b.end}`),
  };
}

/**
 * 예약 계획 (아직 시트에 안 씀). 예약자 = 대화하는 사람 본인.
 * 하나라도 차 있으면 ok:false + reason + suggestions(같은 날 빈 시간, 같은 길이가 들어가는 곳 먼저).
 */
export function planReserve(
  snapshot: ClubSnapshot,
  actor: Pick<DemoSession, "name">,
  input: RoomInput,
): AgentAction {
  const room = snapshot.room;
  const base = { type: "reserve" as const, changedCells: [], notifications: [] };
  if (!room) return { ...base, ok: false, summary: "동방 예약", reason: "타임테이블 시트가 연결되어 있지 않아요." };

  const range = resolveRange(room, input);
  if ("reason" in range) return { ...base, ok: false, summary: `${room.sheet.category} 예약`, reason: range.reason };
  const summary = `${room.sheet.category} ${range.day} ${range.start}~${range.end} 예약: ${actor.name}`;

  // 오늘보다 앞선 요일은 예약하지 않음 (같은 주 기준)
  const today = weekdayOf(referenceDate(snapshot.settings.demoDate));
  const todayIdx = room.days.indexOf(today as Weekday);
  if (todayIdx >= 0 && room.days.indexOf(range.day) < todayIdx) {
    return { ...base, ok: false, summary, reason: `${range.day}요일은 이번 주에 이미 지났어요.` };
  }

  const col = dayColumn(room, range.day)!;
  const taken = col.filter((c) => range.times.includes(c.time) && c.who);
  if (taken.length) {
    const runs = busyRuns(taken);
    const who = josa(runs.map((r) => `${r.start}~${r.end}(${r.who})`).join(", "), "이/가");
    const need = toMinutes(range.end) - toMinutes(range.start);
    const blocks = freeBlocks(room, range.day);
    const fits = blocks.filter((b) => b.minutes >= need);
    const suggestions = [...fits, ...blocks.filter((b) => b.minutes < need)].map((b) => `${range.day} ${b.start}~${b.end}`);
    return {
      ...base,
      ok: false,
      summary,
      reason: `${range.day} ${range.start}~${range.end} 중 ${who} 이미 차 있어서 예약할 수 없어요.`.replace(")가 이미", ")이 이미"),
      suggestions,
    };
  }

  return {
    ...base,
    ok: true,
    summary,
    changedCells: range.times.map((time) => ({
      category: room.sheet.category,
      day: range.day,
      time,
      before: null,
      after: actor.name,
    })),
  };
}
