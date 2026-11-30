/**
 * 담당자 조회 (규칙 기반) — getDuties
 *
 * 스냅샷(ClubSnapshot)만 보고 계산한다. 시트를 읽거나 쓰지 않는다.
 * 시트 이름("찬양" 등)으로 분기하지 않는다 — 어떤 시트든 boards 에 있으면 똑같이 다룬다 (tasks.md 0장 4).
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

/** "싱어" + 1 → "싱어 1", 단일 자리는 역할 이름 그대로 */
export function roleLabel(role: string, seq: number | null): string {
  return seq === null ? role : `${role} ${seq}`;
}

/** 날짜목록형처럼 자리가 하나뿐인 시트인지 (역할 이름을 따로 말할 필요가 없음) */
export function isSingleSlot(board: DutyBoard): boolean {
  return board.slots.length === 1;
}

export function findBoard(snapshot: ClubSnapshot, category: Category): DutyBoard | null {
  return snapshot.boards.find((b) => b.sheet.category === category) ?? null;
}

/** "찬양 싱어 1" / 자리가 하나뿐인 시트는 시트 이름만 ("아침묵상") */
export function dutyLabel(snapshot: ClubSnapshot, duty: Pick<Duty, "category" | "role" | "seq">): string {
  const board = findBoard(snapshot, duty.category);
  if (board && isSingleSlot(board)) return duty.category;
  return `${duty.category} ${roleLabel(duty.role, duty.seq)}`;
}

/** 연결된 시트 순서 (묶음 알림의 대표 `관련`을 정할 때: 먼저 연결된 시트가 앞) */
export function boardOrder(snapshot: ClubSnapshot, category: Category): number {
  const i = snapshot.boards.findIndex((b) => b.sheet.category === category);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

export interface DutyQuery {
  category?: Category;
  date?: DateString;
  name?: string;
}

/** 빈 자리까지 포함한 칸 목록. name 이 null 이면 미배치 */
export function listSlots(
  snapshot: ClubSnapshot,
  query: Omit<DutyQuery, "name"> = {},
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

/** 조건에 맞는 배치 목록 (날짜 → 연결된 시트 순서 → 배치표 행 순서) */
export function getDuties(snapshot: ClubSnapshot, query: DutyQuery = {}): Duty[] {
  const duties = listSlots(snapshot, query).filter(
    (d): d is Duty => d.name !== null && (!query.name || d.name === query.name),
  );
  return duties.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || boardOrder(snapshot, a.category) - boardOrder(snapshot, b.category),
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
