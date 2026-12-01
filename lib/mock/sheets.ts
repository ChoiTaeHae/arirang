/**
 * 가짜 모드(NEXT_PUBLIC_USE_MOCK=1)의 시트 생성 — /api/chat/confirm(시트 생성) 대신 (시연 예비)
 *
 * 만든 시트를 sessionStorage 에 두고, 스냅샷을 읽을 때(lib/snapshot.ts) 날짜목록형 board 로 붙인다.
 * 계정을 바꿔도 새 탭이 남고, 탭을 닫으면 처음 상태(seed)로 돌아간다.
 * 검사·날짜·돌림 배치는 서버와 같은 규칙 함수(lib/agent/tools/create-sheet.ts)를 그대로 쓴다.
 */
import type { AgentAction, ClubSnapshot, DemoSession, DutyBoard, NewSheet } from "@/lib/types";
import { planCreateSheet, type CreateSheetInput } from "@/lib/agent/tools/create-sheet";
import { weekdayOf } from "@/lib/date";

const STORAGE_KEY = "arirang:mock-sheets";

function load(): NewSheet[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(value) ? (value as NewSheet[]) : [];
  } catch {
    return [];
  }
}

/** 날짜목록형 board (read.ts parseDateList 와 같은 모양: slots = [담당], counts = 사람별 횟수) */
function toBoard(sheet: NewSheet): DutyBoard {
  const counts: Record<string, number> = {};
  for (const { name } of sheet.items) counts[name] = (counts[name] ?? 0) + 1;
  return {
    sheet: sheet.sheet,
    dates: sheet.items.map((i) => i.date),
    slots: [{ role: "담당", seq: null, assignees: sheet.items.map((i) => i.name) }],
    applications: [],
    counts,
  };
}

/** 가짜 스냅샷 + 가짜 모드에서 만든 시트 (연결된 시트 맨 뒤 = 탭 맨 뒤) */
export function withMockSheets(snapshot: ClubSnapshot): ClubSnapshot {
  const sheets = load();
  if (sheets.length === 0) return snapshot;
  return { ...snapshot, boards: [...snapshot.boards, ...sheets.map(toBoard)] };
}

/**
 * 카드의 미리보기(전체 날짜·이름)에서 같은 결과가 나오는 입력을 되살린다.
 * (첫 날~마지막 날, 나온 요일, 처음 나온 순서의 사람 = 돌림 순서) — 서버처럼 제안 id 를 풀지 않아도 되게
 */
export function inputFromPreview(sheet: NewSheet): CreateSheetInput {
  const dates = sheet.items.map((i) => i.date);
  return {
    name: sheet.sheet.name,
    category: sheet.sheet.category,
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    weekdays: [...new Set(dates.map(weekdayOf))],
    members: [...new Set(sheet.items.map((i) => i.name))],
  };
}

/** "시트 만들기" (= /api/chat/confirm 의 시트 생성). 지금 스냅샷으로 다시 검사하고 저장 */
export function mockCreateSheet(snapshot: ClubSnapshot, actor: DemoSession, input: CreateSheetInput): AgentAction {
  const plan = planCreateSheet(snapshot, actor, input);
  if (!plan.ok) {
    return {
      type: "createSheet",
      ok: false,
      summary: `${input.name} 시트 만들기`,
      reason: plan.reason,
      changedCells: [],
      notifications: [],
    };
  }
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...load(), plan.newSheet]));
  return {
    type: "createSheet",
    ok: true,
    summary: `${plan.newSheet.sheet.name} 시트 만들기`,
    changedCells: [],
    notifications: [],
    newSheet: plan.newSheet,
  };
}
