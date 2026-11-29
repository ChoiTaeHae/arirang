/**
 * 담당자 조회 (규칙 기반) — getDuties
 *
 * 스냅샷(ClubSnapshot)만 보고 계산한다. 시트를 읽거나 쓰지 않는다.
 */
import type { Category, ClubSnapshot, DateString, DutyBoard } from "@/lib/types";

/** 배치표 한 칸 = 한 사람이 그 날짜에 맡은 역할 하나 */
export interface Duty {
  category: Category;
  date: DateString;
  role: string;
  seq: number | null;
  name: string;
}

/** 하루 안에서 먼저 오는 순서 — 묶음 알림의 대표 카테고리를 정할 때 씀 */
export const CATEGORY_ORDER: Category[] = ["아침묵상", "찬양", "동방"];

/** "싱어" + 1 → "싱어 1", 단일 자리는 역할 이름 그대로 */
export function roleLabel(role: string, seq: number | null): string {
  return seq === null ? role : `${role} ${seq}`;
}

/** "찬양 싱어 1" 처럼 시트 종류까지 붙인 이름 */
export function dutyLabel(duty: Pick<Duty, "category" | "role" | "seq">): string {
  return `${duty.category} ${roleLabel(duty.role, duty.seq)}`;
}

export function findBoard(snapshot: ClubSnapshot, category: Category): DutyBoard | null {
  return snapshot.boards.find((b) => b.sheet.category === category) ?? null;
}

export interface DutyQuery {
  category?: Category;
  date?: DateString;
  name?: string;
  /** true면 빈 자리(미배치)는 빼고 사람이 있는 칸만 */
  assignedOnly?: boolean;
}

/** 빈 자리까지 포함한 칸 목록. name 이 null 이면 미배치 */
export function listSlots(
  snapshot: ClubSnapshot,
  query: Omit<DutyQuery, "name" | "assignedOnly"> = {},
): (Omit<Duty, "name"> & { name: string | null })[] {
  const out: (Omit<Duty, "name"> & { name: string | null })[] = [];
  for (const board of snapshot.boards) {
    const category = board.sheet.category;
    if (query.category && query.category !== category) continue;
    board.dates.forEach((date, i) => {
      if (query.date && query.date !== date) return;
      for (const slot of board.slots) {
        out.push({ category, date, role: slot.role, seq: slot.seq, name: slot.assignees[i] ?? null });
      }
    });
  }
  return out;
}

/** 조건에 맞는 배치 목록 (날짜 → 카테고리 순서 → 배치표 행 순서) */
export function getDuties(snapshot: ClubSnapshot, query: DutyQuery = {}): Duty[] {
  const duties = listSlots(snapshot, query).filter(
    (d): d is Duty => d.name !== null && (!query.name || d.name === query.name),
  );
  return duties.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
  );
}

/** 배치 횟수 = 배치표에 이름이 적힌 칸 수 (시트 하단 COUNTIF 표와 같은 값) */
export function countAssignments(board: DutyBoard): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const slot of board.slots) {
    for (const name of slot.assignees) {
      if (name) counts[name] = (counts[name] ?? 0) + 1;
    }
  }
  return counts;
}
