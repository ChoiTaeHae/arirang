/**
 * 연결된 시트를 이름이 아니라 순서·종류로 다루는 도우미 (tasks.md 0장 4, S5).
 *
 * - 화면 탭 순서 = 스냅샷의 배치표·날짜목록 시트(boards, 연결된 시트 순서) 다음에 타임테이블(room).
 * - 시트를 구분할 때는 category(시트 짧은 이름) 문자열을 비교하지 않고, 그 category 가
 *   boards / room 중 어디에 있는지로 판단한다.
 */
import type { Category, ClubSnapshot, LinkedSheet } from "@/lib/types";

/** 화면에 보일 연결된 시트 (탭 순서) */
export function linkedSheetsOf(snapshot: ClubSnapshot): LinkedSheet[] {
  const sheets = snapshot.boards.map((b) => b.sheet);
  if (snapshot.room) sheets.push(snapshot.room.sheet);
  return sheets;
}

/** 이 category 가 타임테이블(room) 시트인지 */
export function isRoomCategory(snapshot: ClubSnapshot, category: Category): boolean {
  return snapshot.room !== null && snapshot.room.sheet.category === category;
}

/** category 에 해당하는 연결된 시트 */
export function sheetOf(snapshot: ClubSnapshot, category: Category): LinkedSheet | undefined {
  return linkedSheetsOf(snapshot).find((s) => s.category === category);
}

/**
 * 카테고리 글자색 (DESIGN.md 2장). 연결된 시트 순서대로 cat-1 → cat-2 → cat-3, 4번째부터 다시 cat-1.
 * Tailwind 가 클래스 이름을 찾을 수 있게 문자열을 통째로 적어 둔다.
 */
const CATEGORY_TONES = ["text-cat-1", "text-cat-2", "text-cat-3"] as const;

/** 연결되지 않은 category(예: 지워진 시트의 옛 알림)는 text-ink-secondary */
export function categoryTone(snapshot: ClubSnapshot, category: Category): string {
  const i = linkedSheetsOf(snapshot).findIndex((s) => s.category === category);
  return i < 0 ? "text-ink-secondary" : CATEGORY_TONES[i % CATEGORY_TONES.length];
}
