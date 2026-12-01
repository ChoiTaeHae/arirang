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
 * 시트 색 (DESIGN.md 2장). 연결된 시트 순서대로 cat-1 → cat-2 → cat-3, 4번째부터 다시 cat-1.
 * Tailwind 가 클래스 이름을 찾을 수 있게 문자열을 통째로 적어 둔다.
 * - text: 섞인 목록의 카테고리 글자, 시트 패널 선택 탭 글자
 * - bar: 사이드바 "연결된 시트" 줄 앞 3px×12px 막대 (바탕을 칠하는 데 쓰지 않기)
 * - underline: 시트 패널 선택 탭 밑줄 2px
 */
const SHEET_TONES = [
  { text: "text-cat-1", bar: "bg-cat-1", underline: "border-cat-1" },
  { text: "text-cat-2", bar: "bg-cat-2", underline: "border-cat-2" },
  { text: "text-cat-3", bar: "bg-cat-3", underline: "border-cat-3" },
] as const;

export type SheetTone = { text: string; bar: string; underline: string };

/** 연결되지 않은 category(예: 지워진 시트의 옛 알림)는 회색 */
const UNLINKED_TONE: SheetTone = { text: "text-ink-secondary", bar: "bg-line-strong", underline: "border-ink" };

/** 시트 순서 색 세 가지 (글자·막대·밑줄) */
export function sheetTone(snapshot: ClubSnapshot, category: Category): SheetTone {
  const i = linkedSheetsOf(snapshot).findIndex((s) => s.category === category);
  return i < 0 ? UNLINKED_TONE : SHEET_TONES[i % SHEET_TONES.length];
}

/** 카테고리 글자색 (`text-cat-1` 등). 연결되지 않은 category 는 text-ink-secondary */
export function categoryTone(snapshot: ClubSnapshot, category: Category): string {
  return sheetTone(snapshot, category).text;
}
