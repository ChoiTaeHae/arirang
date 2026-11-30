import type { DateString } from "@/lib/types";

const KO_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** "2026-12-08" → 로컬 자정 Date (UTC 해석으로 하루 밀리지 않게) */
export function parseDate(date: DateString): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDateString(date: Date): DateString {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "2026-12-08" → "12/8 (화)" */
export function formatShortDate(date: DateString): string {
  const d = parseDate(date);
  return `${d.getMonth() + 1}/${d.getDate()} (${KO_WEEKDAYS[d.getDay()]})`;
}

export function weekdayOf(date: DateString): (typeof KO_WEEKDAYS)[number] {
  return KO_WEEKDAYS[parseDate(date).getDay()];
}

/** 그 주 월요일 + offset일 (월요일 시작 기준) */
export function mondayOf(date: DateString, offset = 0): DateString {
  const d = parseDate(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset);
  return toDateString(d);
}

/** 월요일 시작 기준으로 같은 주인지 */
export function isSameWeek(a: DateString, b: DateString): boolean {
  return mondayOf(a) === mondayOf(b);
}

/** "2026-12-08" → "12/8" */
export function formatMonthDay(date: DateString): string {
  const d = parseDate(date);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 설정의 시연 기준일, 없으면 오늘 */
export function referenceDate(demoDate: DateString | null): DateString {
  return demoDate ?? toDateString(new Date());
}

/**
 * 그 날짜가 속한 주(월요일 시작)의 이름 — "12월 2주차".
 * 주의 목요일이 속한 달로 센다 (11/30~12/6 주 = 12월 1주차, 12/7~12/13 주 = 12월 2주차 — 동방 G1과 같음).
 */
export function weekLabel(date: DateString): string {
  const thursday = parseDate(mondayOf(date, 3));
  return `${thursday.getMonth() + 1}월 ${Math.ceil(thursday.getDate() / 7)}주차`;
}
