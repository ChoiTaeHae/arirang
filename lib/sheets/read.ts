/**
 * 시트 읽기 — 탭 하나를 읽어 ClubSnapshot 조각으로 바꾸는 함수들 (서버 전용)
 *
 * 구조는 docs/data-schema.md 기준. 함수는 두 층으로 나뉜다.
 *
 * 1) parse○○(rows)  : 탭의 셀 값(2차원 배열) → 타입. 구글 API를 부르지 않는 순수 함수
 * 2) read○○(...)     : 구글에서 읽고 parse○○ 로 바꿈. 에이전트 도구는 필요한 탭만 이걸로 읽으면 된다
 *
 * 화면용 전체 스냅샷(readClubSnapshot)은 API 한도를 아끼려고 **파일마다 batchGet 한 번**으로 읽는다.
 *   시스템 시트 1회(탭 5개) + 배치표 시트마다 1회(신청·배치표) + 동방 1회(현재주차 탭) = 4회
 *
 * 셀 값은 UNFORMATTED_VALUE 로 받는다: 날짜는 엑셀 일련번호(46364), 시각은 하루 비율(0.625),
 * 체크박스는 true/false, 빈칸은 "" 또는 줄 끝 생략 → 모두 여기서 문자열/불리언/null 로 바꾼다.
 */
import type {
  Category,
  ClubDoc,
  ClubSettings,
  ClubSnapshot,
  DateString,
  DocKind,
  DutyApplication,
  DutyBoard,
  DutySlot,
  LinkedSheet,
  Member,
  Notification,
  Permission,
  RoomWeek,
  SheetKind,
  TimeString,
  Weekday,
} from "@/lib/types";
import { CATEGORIES, DOC_KINDS, PERMISSIONS, SHEET_KINDS, WEEKDAYS } from "@/lib/types";
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";

/** 구글 API가 돌려주는 셀 값 */
export type Cell = string | number | boolean | null | undefined;
export type Rows = Cell[][];

/* ------------------------------------------------------------ 탭 이름 */

export const SYSTEM_TABS = {
  members: "부원",
  linkedSheets: "연결된 시트",
  docs: "문서함",
  notifications: "알림함",
  settings: "설정",
} as const;

export const BOARD_TABS = {
  applications: "신청",
  board: "배치표",
} as const;

/* ------------------------------------------------------------ 셀 변환 */

/** 빈칸("", 공백, 없음) → null, 나머지는 앞뒤 공백 없앤 문자열 */
export function cellText(cell: Cell): string | null {
  if (cell === null || cell === undefined) return null;
  const text = String(cell).trim();
  return text === "" ? null : text;
}

/** 체크박스 TRUE/FALSE (문자열로 와도 처리) */
export function cellBool(cell: Cell): boolean {
  if (typeof cell === "boolean") return cell;
  return cellText(cell)?.toUpperCase() === "TRUE";
}

/** 엑셀 일련번호(1899-12-30 기준 일수) → "YYYY-MM-DD" */
export function serialToDate(serial: number): DateString {
  const ms = Math.round((Math.floor(serial) - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * 날짜 칸 → "YYYY-MM-DD" | null
 * 숫자(일련번호), "2026-12-08", "2026. 12. 8", "2026/12/8" 를 받는다.
 */
export function cellDate(cell: Cell): DateString | null {
  if (typeof cell === "number") return serialToDate(cell);
  const text = cellText(cell);
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return serialToDate(Number(text));
  const m = text.match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

/** 시각 칸 → "HH:mm" | null. 하루 비율(0.625) 또는 "15:30" 문자열 */
export function cellTime(cell: Cell): TimeString | null {
  let minutes: number;
  if (typeof cell === "number") {
    minutes = Math.round((cell % 1) * 24 * 60);
  } else {
    const m = cellText(cell)?.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    minutes = Number(m[1]) * 60 + Number(m[2]);
  }
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${h}:${mm}`;
}

function cellNumber(cell: Cell): number | null {
  if (typeof cell === "number") return cell;
  const text = cellText(cell);
  if (text === null) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function oneOf<T extends string>(list: readonly T[], value: string | null): T | null {
  return value !== null && (list as readonly string[]).includes(value) ? (value as T) : null;
}

/** 머리글 줄(첫 줄)의 열 이름 → 열 번호 */
function headerIndex(header: Cell[] | undefined): Record<string, number> {
  const index: Record<string, number> = {};
  (header ?? []).forEach((cell, i) => {
    const name = cellText(cell);
    if (name !== null && !(name in index)) index[name] = i;
  });
  return index;
}

/** 첫 줄이 머리글인 표 → 머리글 이름으로 꺼내는 함수 목록 (완전히 빈 줄은 건너뜀) */
function tableRows(rows: Rows): ((column: string) => Cell)[] {
  const index = headerIndex(rows[0]);
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => cellText(cell) !== null))
    .map((row) => (column: string) => (column in index ? row[index[column]] : undefined));
}

/** 첫 칸(A열)들이 `labels` 순서대로 적힌 줄 번호. 없으면 -1 */
function findRow(rows: Rows, labels: string[], from = 0): number {
  for (let r = from; r < rows.length; r++) {
    if (labels.every((label, i) => cellText(rows[r]?.[i]) === label)) return r;
  }
  return -1;
}

/* ------------------------------------------------ 시스템 시트: 탭별 파싱 */

/** 탭 `부원`: id | 이름 | 권한 | 직책 */
export function parseMembers(rows: Rows): Member[] {
  return tableRows(rows).flatMap((get) => {
    const id = cellText(get("id"));
    const name = cellText(get("이름"));
    if (!id || !name) return [];
    return [
      {
        id,
        name,
        permission: oneOf<Permission>(PERMISSIONS, cellText(get("권한"))) ?? "부원",
        position: cellText(get("직책")),
      },
    ];
  });
}

/** 탭 `연결된 시트`: 이름 | 종류 | 시트ID | 관련 (종류·관련이 목록에 없는 줄은 건너뜀) */
export function parseLinkedSheets(rows: Rows): LinkedSheet[] {
  return tableRows(rows).flatMap((get) => {
    const name = cellText(get("이름"));
    const kind = oneOf<SheetKind>(SHEET_KINDS, cellText(get("종류")));
    const category = oneOf<Category>(CATEGORIES, cellText(get("관련")));
    if (!name || !kind || !category) return [];
    return [{ name, kind, sheetId: cellText(get("시트ID")) ?? "", category }];
  });
}

/** 탭 `문서함`: 제목 | 링크 | 분류 | 설명 */
export function parseDocs(rows: Rows): ClubDoc[] {
  return tableRows(rows).flatMap((get) => {
    const title = cellText(get("제목"));
    if (!title) return [];
    return [
      {
        title,
        url: cellText(get("링크")) ?? "",
        kind: oneOf<DocKind>(DOC_KINDS, cellText(get("분류"))) ?? "서류",
        description: cellText(get("설명")) ?? "",
      },
    ];
  });
}

/** 탭 `알림함`: id | 받는사람 | 내용 | 관련 | 날짜 | 생성시각 | 읽음 */
export function parseNotifications(rows: Rows): Notification[] {
  return tableRows(rows).flatMap((get) => {
    const id = cellText(get("id"));
    const to = cellText(get("받는사람"));
    const category = oneOf<Category>(CATEGORIES, cellText(get("관련")));
    if (!id || !to || !category) return [];
    return [
      {
        id,
        to,
        content: cellText(get("내용")) ?? "",
        category,
        date: cellDate(get("날짜")) ?? "",
        createdAt: cellText(get("생성시각")) ?? "",
        read: cellBool(get("읽음")),
      },
    ];
  });
}

/** 탭 `설정`: 키 | 값 (동아리이름, 현재주차, 찬양요일, 시연기준일) */
export function parseSettings(rows: Rows): ClubSettings {
  const values = new Map<string, Cell>();
  for (const get of tableRows(rows)) {
    const key = cellText(get("키"));
    if (key) values.set(key, get("값"));
  }
  return {
    clubName: cellText(values.get("동아리이름")) ?? "",
    currentWeek: cellText(values.get("현재주차")) ?? "",
    worshipDay: oneOf<Weekday>(WEEKDAYS, cellText(values.get("찬양요일"))) ?? "화",
    demoDate: cellDate(values.get("시연기준일")),
  };
}

/* ---------------------------------- 배치표형 시트 (찬양 / 아침묵상): 파싱 */

/**
 * 탭 `신청`: 머리글 `역할 | 이름 | 날짜…` 아래 한 줄 = (역할, 이름, 날짜별 체크박스)
 * available 은 `dates`(배치표의 날짜) 순서에 맞춘다. 신청 탭에 없는 날짜는 false.
 */
export function parseApplications(rows: Rows, dates: DateString[]): DutyApplication[] {
  const headerRow = findRow(rows, ["역할", "이름"]);
  if (headerRow < 0) return [];
  const header = rows[headerRow];
  const columnOf = new Map<DateString, number>();
  header.forEach((cell, i) => {
    if (i < 2) return;
    const date = cellDate(cell);
    if (date && !columnOf.has(date)) columnOf.set(date, i);
  });

  const result: DutyApplication[] = [];
  for (const row of rows.slice(headerRow + 1)) {
    const role = cellText(row[0]);
    const name = cellText(row[1]);
    if (!role || !name) continue;
    result.push({
      role,
      name,
      available: dates.map((date) => {
        const col = columnOf.get(date);
        return col === undefined ? false : cellBool(row[col]);
      }),
    });
  }
  return result;
}

/**
 * 탭 `배치표`
 *   머리글 `역할 | 순번 | 날짜…` → 그 아래 자리(slot) 줄들
 *   → `이름 | 배치 횟수` 머리글 → 그 아래 사람별 배치 횟수
 */
export function parseBoardTab(rows: Rows): {
  dates: DateString[];
  slots: DutySlot[];
  counts: Record<string, number>;
} {
  const headerRow = findRow(rows, ["역할", "순번"]);
  if (headerRow < 0) return { dates: [], slots: [], counts: {} };

  const dateColumns: { date: DateString; col: number }[] = [];
  rows[headerRow].forEach((cell, col) => {
    if (col < 2) return;
    const date = cellDate(cell);
    if (date) dateColumns.push({ date, col });
  });

  const countsRow = findRow(rows, ["이름", "배치 횟수"], headerRow + 1);
  const slotEnd = countsRow < 0 ? rows.length : countsRow;

  const slots: DutySlot[] = [];
  for (const row of rows.slice(headerRow + 1, slotEnd)) {
    const role = cellText(row[0]);
    if (!role) continue;
    const seq = cellNumber(row[1]);
    slots.push({
      role,
      seq: seq === null ? null : seq,
      assignees: dateColumns.map(({ col }) => cellText(row[col])),
    });
  }

  const counts: Record<string, number> = {};
  if (countsRow >= 0) {
    for (const row of rows.slice(countsRow + 1)) {
      const name = cellText(row[0]);
      if (!name) continue;
      counts[name] = cellNumber(row[1]) ?? 0;
    }
  }

  return { dates: dateColumns.map(({ date }) => date), slots, counts };
}

/** `신청` + `배치표` 두 탭 → DutyBoard */
export function parseDutyBoard(
  sheet: LinkedSheet,
  applicationRows: Rows,
  boardRows: Rows,
): DutyBoard {
  const { dates, slots, counts } = parseBoardTab(boardRows);
  return {
    sheet,
    dates,
    slots,
    applications: parseApplications(applicationRows, dates),
    counts,
  };
}

/* ------------------------------------------ 타임테이블형 시트 (동방): 파싱 */

/**
 * 주차 탭 (예: `12월 2주차`)
 *   요일 머리글 줄(B~F = 월~금) 아래로 A열 = 시각, B~F = 예약자 이름
 */
export function parseRoomWeek(sheet: LinkedSheet, label: string, rows: Rows): RoomWeek {
  let headerRow = -1;
  const dayColumns: { day: Weekday; col: number }[] = [];
  for (let r = 0; r < rows.length && headerRow < 0; r++) {
    const found: { day: Weekday; col: number }[] = [];
    rows[r].forEach((cell, col) => {
      const day = oneOf<Weekday>(WEEKDAYS, cellText(cell));
      if (day && !found.some((f) => f.day === day)) found.push({ day, col });
    });
    if (found.length >= 2) {
      headerRow = r;
      dayColumns.push(...found);
    }
  }

  const times: TimeString[] = [];
  const cells: (string | null)[][] = [];
  if (headerRow >= 0) {
    for (const row of rows.slice(headerRow + 1)) {
      const time = cellTime(row[0]);
      if (!time) continue;
      times.push(time);
      cells.push(dayColumns.map(({ col }) => cellText(row[col])));
    }
  }

  return { sheet, label, days: dayColumns.map(({ day }) => day), times, cells };
}

/* ------------------------------------------------------------ 구글에서 읽기 */

/** 탭 이름 → A1 범위 (작은따옴표 이스케이프) */
function tabRange(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

/**
 * 한 파일의 여러 탭을 batchGet 한 번으로 읽는다. 결과는 tabs 순서 그대로.
 * 없는 탭이 섞이면 구글이 요청 전체를 거절하므로, 탭 이름은 정확히 넘길 것.
 */
export async function readTabs(spreadsheetId: string, tabs: string[]): Promise<Rows[]> {
  const res = await getSheetsClient().spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: tabs.map(tabRange),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  const ranges = res.data.valueRanges ?? [];
  return tabs.map((_, i) => (ranges[i]?.values ?? []) as Rows);
}

async function readSystemTab(tab: string): Promise<Rows> {
  const [rows] = await readTabs(getSystemSpreadsheetId(), [tab]);
  return rows;
}

// --- 시스템 시트: 탭 하나씩 (에이전트 도구용) ---

export async function readMembers(): Promise<Member[]> {
  return parseMembers(await readSystemTab(SYSTEM_TABS.members));
}

export async function readLinkedSheets(): Promise<LinkedSheet[]> {
  return parseLinkedSheets(await readSystemTab(SYSTEM_TABS.linkedSheets));
}

export async function readDocs(): Promise<ClubDoc[]> {
  return parseDocs(await readSystemTab(SYSTEM_TABS.docs));
}

export async function readNotifications(): Promise<Notification[]> {
  return parseNotifications(await readSystemTab(SYSTEM_TABS.notifications));
}

export async function readSettings(): Promise<ClubSettings> {
  return parseSettings(await readSystemTab(SYSTEM_TABS.settings));
}

// --- 시스템 시트: 5개 탭 한 번에 (화면 스냅샷용) ---

export interface SystemData {
  members: Member[];
  linkedSheets: LinkedSheet[];
  docs: ClubDoc[];
  notifications: Notification[];
  settings: ClubSettings;
}

export async function readSystem(): Promise<SystemData> {
  const [members, linkedSheets, docs, notifications, settings] = await readTabs(
    getSystemSpreadsheetId(),
    [
      SYSTEM_TABS.members,
      SYSTEM_TABS.linkedSheets,
      SYSTEM_TABS.docs,
      SYSTEM_TABS.notifications,
      SYSTEM_TABS.settings,
    ],
  );
  return {
    members: parseMembers(members),
    linkedSheets: parseLinkedSheets(linkedSheets),
    docs: parseDocs(docs),
    notifications: parseNotifications(notifications),
    settings: parseSettings(settings),
  };
}

// --- 연결된 시트 ---

/** 배치표형 시트 하나 (`신청` + `배치표`, batchGet 1회) */
export async function readDutyBoard(sheet: LinkedSheet): Promise<DutyBoard> {
  const [applications, board] = await readTabs(sheet.sheetId, [
    BOARD_TABS.applications,
    BOARD_TABS.board,
  ]);
  return parseDutyBoard(sheet, applications, board);
}

/** 동방 타임테이블에서 `week` 이름의 탭 하나 (보통 settings.currentWeek) */
export async function readRoomWeek(sheet: LinkedSheet, week: string): Promise<RoomWeek> {
  const [rows] = await readTabs(sheet.sheetId, [week]);
  return parseRoomWeek(sheet, week, rows);
}

/* ------------------------------------------------------------ 전체 스냅샷 */

/** GET /api/sheets 가 돌려주는 전체 스냅샷 (구글 API 호출 = 파일 수만큼) */
export async function readClubSnapshot(): Promise<ClubSnapshot> {
  const system = await readSystem();
  const boardSheets = system.linkedSheets.filter((s) => s.kind === "배치표" && s.sheetId);
  const roomSheet = system.linkedSheets.find((s) => s.kind === "타임테이블" && s.sheetId);
  const week = system.settings.currentWeek;

  const [boards, room] = await Promise.all([
    Promise.all(boardSheets.map(readDutyBoard)),
    roomSheet && week ? readRoomWeek(roomSheet, week) : Promise.resolve(null),
  ]);

  return {
    settings: system.settings,
    members: system.members,
    boards,
    room,
    docs: system.docs,
    notifications: system.notifications,
    fetchedAt: new Date().toISOString(),
  };
}
