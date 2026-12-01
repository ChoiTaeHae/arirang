/**
 * 시트 읽기 — 탭 하나를 읽어 ClubSnapshot 조각으로 바꾸는 함수들 (서버 전용)
 *
 * 구조는 docs/data-schema.md v0.4 기준. 함수는 두 층으로 나뉜다.
 *
 * 1) parse○○(rows)  : 탭의 셀 값(2차원 배열) → 타입. 구글 API를 부르지 않는 순수 함수
 * 2) read○○(...)     : 구글에서 읽고 parse○○ 로 바꿈. 에이전트 도구는 필요한 탭만 이걸로 읽으면 된다
 *
 * 화면용 전체 스냅샷(readClubSnapshot)은 API 한도를 아끼려고 **파일마다 batchGet 한 번**으로 읽는다.
 *   시스템 시트 1회(탭 6개) + 배치표 시트마다 1회(신청·배치표) + 날짜목록 시트마다 1회(첫 탭)
 *   + 동방 1회(첫 탭) = 4회
 *
 * 셀 값은 UNFORMATTED_VALUE 로 받는다: 날짜는 엑셀 일련번호(46364), 시각은 하루 비율(0.625),
 * 체크박스는 true/false, 빈칸은 "" 또는 줄 끝 생략 → 모두 여기서 문자열/불리언/null 로 바꾼다.
 *
 * 동아리 시트의 날짜에는 연도가 없다 (찬양 머리글 "12/8 (화)", 아침묵상 A열 "12월" + B열 "8 화").
 * 연도는 `설정`의 시연기준일 연도(baseYear)에서 시작해, 위→아래·왼→오른쪽으로 읽다가
 * 월이 작아지면(12월 → 1월) 다음 해로 넘긴다 → createYearResolver
 */
import type {
  ChangeMode,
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
  SwapRequest,
  SwapStatus,
  TimeString,
  Weekday,
} from "@/lib/types";
import {
  CHANGE_MODES,
  DOC_KINDS,
  PERMISSIONS,
  SHEET_KINDS,
  SWAP_STATUSES,
  WEEKDAYS,
} from "@/lib/types";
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
  swaps: "교환요청",
} as const;

export const BOARD_TABS = {
  applications: "신청",
  board: "배치표",
} as const;

/**
 * 탭 이름 없는 범위 = 파일의 첫 탭. 날짜목록(아침묵상)·타임테이블(동방)은 첫 탭을 읽는다
 * (실제 동아리 시트의 탭 이름은 "아묵 섬김", "시트1"처럼 제각각이라 이름에 기대지 않음)
 */
export const FIRST_TAB_RANGE = "A:Z";

/** 동방 타임테이블에서 주차 라벨("12월 2주차")이 있는 칸 = G1 */
export const ROOM_LABEL_CELL = { row: 0, col: 6 } as const;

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

/* ------------------------------------------------ 연도 없는 날짜 */

export interface MonthDay {
  month: number; // 1~12
  day: number; // 1~31
}

function validMonthDay(month: number, day: number): MonthDay | null {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { month, day } : null;
}

/** "12/8 (화)", "12/8", "12.8" → { month: 12, day: 8 } | null (찬양 날짜 머리글) */
export function cellMonthDay(cell: Cell): MonthDay | null {
  const m = cellText(cell)?.match(/^(\d{1,2})\s*[/.]\s*(\d{1,2})(?!\d)/);
  return m ? validMonthDay(Number(m[1]), Number(m[2])) : null;
}

/** 설정의 시연기준일 연도, 없으면 올해 */
export function baseYearOf(settings: Pick<ClubSettings, "demoDate">): number {
  const year = settings.demoDate ? Number(settings.demoDate.slice(0, 4)) : NaN;
  return Number.isFinite(year) ? year : new Date().getFullYear();
}

/**
 * 연도 없는 날짜를 **시트에 적힌 순서대로** 넣으면 "YYYY-MM-DD" 를 돌려준다.
 * 첫 날짜는 baseYear, 앞 날짜보다 월이 작아지면(12월 → 1월) 다음 해.
 * 연도까지 적힌 날짜(resolveFull)를 만나면 그 연도로 맞춘다.
 *
 * 예) baseYear 2026: 11/24 → 2026-11-24, 12/29 → 2026-12-29, 1/5 → 2027-01-05
 */
export function createYearResolver(baseYear: number) {
  let year = baseYear;
  let prevMonth: number | null = null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    resolve({ month, day }: MonthDay): DateString {
      if (prevMonth !== null && month < prevMonth) year++;
      prevMonth = month;
      return `${year}-${pad(month)}-${pad(day)}`;
    },
    resolveFull(date: DateString): DateString {
      year = Number(date.slice(0, 4));
      prevMonth = Number(date.slice(5, 7));
      return date;
    },
  };
}

/**
 * 날짜 머리글 칸들(왼→오른쪽) → 날짜. 날짜가 아닌 칸은 null.
 * "12/8 (화)" 글자(v0.4)와 연도까지 있는 날짜(일련번호, "2026-12-08")를 모두 받는다.
 * 시트 쓰기(write.ts)에서 머리글로 열을 찾을 때도 이 함수를 쓰면 읽기와 날짜가 맞는다.
 */
export function headerDates(cells: Cell[], baseYear: number): (DateString | null)[] {
  const resolver = createYearResolver(baseYear);
  return cells.map((cell) => {
    // 글자는 "12/8" 모양을 먼저 본다 ("12.8"이 일련번호로 읽히지 않게)
    const md = typeof cell === "number" ? null : cellMonthDay(cell);
    if (md) return resolver.resolve(md);
    const full = cellDate(cell);
    return full ? resolver.resolveFull(full) : null;
  });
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

/** 종류만 적고 변경 방식을 비워 둔 줄의 기본값 */
const DEFAULT_MODE: Record<SheetKind, ChangeMode> = {
  배치표: "대표 선택",
  날짜목록: "당사자 교환",
  타임테이블: "빈칸 예약",
};

/**
 * 탭 `연결된 시트`: 이름 | 종류 | 변경 방식 | 시트ID | 관련 | 탭
 * 종류가 목록에 없거나 관련(시트 짧은 이름)이 빈 줄은 건너뜀. 변경 방식이 비었거나 목록에 없으면 종류의 기본값.
 * `탭`이 비었으면(또는 열이 없으면) tab 을 넣지 않는다 = 파일의 첫 탭.
 */
export function parseLinkedSheets(rows: Rows): LinkedSheet[] {
  return tableRows(rows).flatMap((get) => {
    const name = cellText(get("이름"));
    const kind = oneOf<SheetKind>(SHEET_KINDS, cellText(get("종류")));
    const category = cellText(get("관련"));
    if (!name || !kind || !category) return [];
    const mode = oneOf<ChangeMode>(CHANGE_MODES, cellText(get("변경 방식"))) ?? DEFAULT_MODE[kind];
    const tab = cellText(get("탭"));
    return [{ name, kind, mode, sheetId: cellText(get("시트ID")) ?? "", category, ...(tab ? { tab } : {}) }];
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

/** 탭 `알림함`: id | 받는사람 | 내용 | 관련 | 날짜 | 생성시각 | 읽음 | 요청id */
export function parseNotifications(rows: Rows): Notification[] {
  return tableRows(rows).flatMap((get) => {
    const id = cellText(get("id"));
    const to = cellText(get("받는사람"));
    const category = cellText(get("관련"));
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
        // 교환 요청 알림만 값이 있음 (`요청id` 열이 없는 예전 시트는 모두 null)
        requestId: cellText(get("요청id")),
      },
    ];
  });
}

/**
 * 탭 `교환요청`: id | 시트 | 요청자 | 요청자날짜 | 상대 | 상대날짜 | 상태 | 생성시각 | 처리시각
 * 상태가 목록(대기/완료/거절/만료/취소)에 없는 줄은 건너뜀 — lib/sheets/swaps.ts 의 readSwapTable 과 같은 규칙.
 * 만료 판정은 하지 않는다(시트에 적힌 상태 그대로). 화면은 lib/swaps.ts 의 swapStatusAt 으로 본다.
 */
export function parseSwapRequests(rows: Rows): SwapRequest[] {
  return tableRows(rows).flatMap((get) => {
    const id = cellText(get("id"));
    const status = oneOf<SwapStatus>(SWAP_STATUSES, cellText(get("상태")));
    if (!id || !status) return [];
    return [
      {
        id,
        sheet: cellText(get("시트")) ?? "",
        from: cellText(get("요청자")) ?? "",
        fromDate: cellDate(get("요청자날짜")) ?? "",
        to: cellText(get("상대")) ?? "",
        toDate: cellDate(get("상대날짜")) ?? "",
        status,
        createdAt: cellText(get("생성시각")) ?? "",
        decidedAt: cellText(get("처리시각")),
      },
    ];
  });
}

/**
 * 탭 `설정`: 키 | 값 (동아리이름, 시연기준일, 새시트파일). 시트에 남은 다른 키(예전 요일 설정 등)는 읽지 않는다 (v0.4.1)
 * v0.4에서 `현재주차` 키는 없어지고 currentWeek 는 동방 G1에서 채운다(readClubSnapshot).
 * 예전 시트에 `현재주차`가 남아 있으면 G1이 비었을 때만 쓰인다.
 */
export function parseSettings(rows: Rows): ClubSettings {
  const values = new Map<string, Cell>();
  for (const get of tableRows(rows)) {
    const key = cellText(get("키"));
    if (key) values.set(key, get("값"));
  }
  return {
    clubName: cellText(values.get("동아리이름")) ?? "",
    currentWeek: cellText(values.get("현재주차")) ?? "",
    demoDate: cellDate(values.get("시연기준일")),
    // 시트 생성이 새 탭을 추가할 파일. 비었으면 키를 넣지 않는다
    ...(cellText(values.get("새시트파일")) ? { newSheetFileId: cellText(values.get("새시트파일"))! } : {}),
  };
}

/* ------------------------------------------- 배치표형 시트 (찬양): 파싱 */

/** 머리글 줄에서 첫 두 칸(역할|이름, 역할|순번) 뒤의 날짜 열들 */
function dateColumnsOf(header: Cell[], baseYear: number): { date: DateString; col: number }[] {
  return headerDates(header.slice(2), baseYear).flatMap((date, i) =>
    date ? [{ date, col: i + 2 }] : [],
  );
}

/**
 * 탭 `신청`: 머리글 `역할 | 이름 | 날짜…` 아래 한 줄 = (역할, 이름, 날짜별 체크박스)
 * available 은 `dates`(배치표의 날짜) 순서에 맞춘다. 신청 탭에 없는 날짜는 false.
 */
export function parseApplications(
  rows: Rows,
  dates: DateString[],
  baseYear: number,
): DutyApplication[] {
  const headerRow = findRow(rows, ["역할", "이름"]);
  if (headerRow < 0) return [];
  const columnOf = new Map<DateString, number>();
  for (const { date, col } of dateColumnsOf(rows[headerRow], baseYear)) {
    if (!columnOf.has(date)) columnOf.set(date, col);
  }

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
export function parseBoardTab(
  rows: Rows,
  baseYear: number,
): {
  dates: DateString[];
  slots: DutySlot[];
  counts: Record<string, number>;
} {
  const headerRow = findRow(rows, ["역할", "순번"]);
  if (headerRow < 0) return { dates: [], slots: [], counts: {} };

  const dateColumns = dateColumnsOf(rows[headerRow], baseYear);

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
  baseYear: number,
): DutyBoard {
  const { dates, slots, counts } = parseBoardTab(boardRows, baseYear);
  return {
    sheet,
    dates,
    slots,
    applications: parseApplications(applicationRows, dates, baseYear),
    counts,
  };
}

/* --------------------------------------- 날짜목록형 시트 (아침묵상): 파싱 */

/** 날짜목록형의 유일한 자리 이름 (docs/tasks.md 3.1) */
export const DATE_LIST_ROLE = "담당";

/**
 * 날짜목록 탭 (머리글 없음, 위→아래)
 *   A = 그 달 첫 줄에만 "11월 아묵 섬김" 같은 월 표시
 *   B = "8 화" (일 + 요일). "12/8"처럼 월까지 적혀 있으면 그 월을 쓴다
 *   C = 담당자 이름 (빈칸 = 미배치)
 * → DutyBoard: slots = [{ role: "담당", seq: null }], applications = [], counts = 사람별 횟수
 *
 * 월 표시가 나오기 전 줄, B가 날짜가 아닌 줄은 건너뛴다.
 */
export function parseDateList(sheet: LinkedSheet, rows: Rows, baseYear: number): DutyBoard {
  const resolver = createYearResolver(baseYear);
  let month: number | null = null;
  const dates: DateString[] = [];
  const assignees: (string | null)[] = [];

  for (const row of rows) {
    const monthLabel = cellText(row[0])?.match(/(\d{1,2})\s*월/);
    if (monthLabel) month = Number(monthLabel[1]);

    let date: DateString | null = null;
    const md = typeof row[1] === "number" ? null : cellMonthDay(row[1]);
    const dayOnly = cellText(row[1])?.match(/^(\d{1,2})(?![\d/.])/);
    if (md) {
      month = md.month;
      date = resolver.resolve(md);
    } else if (dayOnly && month !== null) {
      const parsed = validMonthDay(month, Number(dayOnly[1]));
      if (parsed) date = resolver.resolve(parsed);
    }
    if (!date) continue;

    dates.push(date);
    assignees.push(cellText(row[2]));
  }

  const counts: Record<string, number> = {};
  for (const name of assignees) if (name) counts[name] = (counts[name] ?? 0) + 1;

  return {
    sheet,
    dates,
    slots: [{ role: DATE_LIST_ROLE, seq: null, assignees }],
    applications: [],
    counts,
  };
}

/* ------------------------------------------ 타임테이블형 시트 (동방): 파싱 */

/**
 * 타임테이블 탭 하나 (v0.4: 첫 탭 `시트1`, 주차마다 탭을 만들지 않음)
 *   G1 = 주차 라벨 "12월 2주차"
 *   요일 머리글 줄(B~F = 월~금) 아래로 A열 = 시각, B~F = 예약자 이름 또는 행사명("기도회")
 */
export function parseRoomWeek(sheet: LinkedSheet, rows: Rows): RoomWeek {
  const label = cellText(rows[ROOM_LABEL_CELL.row]?.[ROOM_LABEL_CELL.col]) ?? "";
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
export function tabRange(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

/**
 * 한 파일의 여러 탭을 batchGet 한 번으로 읽는다. 결과는 tabs 순서 그대로.
 * 없는 탭이 섞이면 구글이 요청 전체를 거절하므로, 탭 이름은 정확히 넘길 것.
 */
export async function readTabs(spreadsheetId: string, tabs: string[]): Promise<Rows[]> {
  return readRanges(spreadsheetId, tabs.map(tabRange));
}

/** A1 범위를 그대로 batchGet. 탭 이름이 없는 범위("A:Z")는 첫 탭 */
export async function readRanges(spreadsheetId: string, ranges: string[]): Promise<Rows[]> {
  const res = await getSheetsClient().spreadsheets.values.batchGet({
    spreadsheetId,
    ranges,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  const result = res.data.valueRanges ?? [];
  return ranges.map((_, i) => (result[i]?.values ?? []) as Rows);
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

export async function readSwapRequests(): Promise<SwapRequest[]> {
  return parseSwapRequests(await readSystemTab(SYSTEM_TABS.swaps));
}

// --- 시스템 시트: 6개 탭 한 번에 (화면 스냅샷용) ---

export interface SystemData {
  members: Member[];
  linkedSheets: LinkedSheet[];
  docs: ClubDoc[];
  notifications: Notification[];
  settings: ClubSettings;
  swaps: SwapRequest[];
}

const BASE_SYSTEM_TABS = [
  SYSTEM_TABS.members,
  SYSTEM_TABS.linkedSheets,
  SYSTEM_TABS.docs,
  SYSTEM_TABS.notifications,
  SYSTEM_TABS.settings,
];

/**
 * `교환요청` 탭은 T4(11/30)에 생겼다. 없는 탭이 섞이면 batchGet 전체가 거절되므로,
 * 실패하면 그 탭만 빼고 한 번 더 읽는다 (화면 전체가 멈추지 않게, swaps = [])
 */
async function readSystemRows(): Promise<{ base: Rows[]; swaps: Rows }> {
  const id = getSystemSpreadsheetId();
  try {
    const rows = await readTabs(id, [...BASE_SYSTEM_TABS, SYSTEM_TABS.swaps]);
    return { base: rows.slice(0, BASE_SYSTEM_TABS.length), swaps: rows[BASE_SYSTEM_TABS.length] };
  } catch (error) {
    // 한도 초과(429)·네트워크 오류는 다시 읽어도 같으므로(오히려 한도를 더 씀) 그대로 던진다.
    // 탭이 없을 때(400 "Unable to parse range")만 그 탭을 빼고 다시 읽는다.
    if (!isMissingRangeError(error)) throw error;
    console.warn(`[readSystem] '${SYSTEM_TABS.swaps}' 탭 없이 다시 읽어요.`);
    return { base: await readTabs(id, BASE_SYSTEM_TABS), swaps: [] };
  }
}

function isMissingRangeError(error: unknown): boolean {
  const e = error as { status?: number; code?: number | string; message?: string };
  const status = e?.status ?? (typeof e?.code === "number" ? e.code : undefined);
  return status === 400 && /parse range/i.test(e?.message ?? "");
}

export async function readSystem(): Promise<SystemData> {
  const {
    base: [members, linkedSheets, docs, notifications, settings],
    swaps,
  } = await readSystemRows();
  return {
    members: parseMembers(members),
    linkedSheets: parseLinkedSheets(linkedSheets),
    docs: parseDocs(docs),
    notifications: parseNotifications(notifications),
    settings: parseSettings(settings),
    swaps: parseSwapRequests(swaps),
  };
}

// --- 연결된 시트 ---

/** 배치표형 시트 하나 (`신청` + `배치표`, batchGet 1회). baseYear = baseYearOf(settings) */
export async function readDutyBoard(sheet: LinkedSheet, baseYear: number): Promise<DutyBoard> {
  const [applications, board] = await readTabs(sheet.sheetId, [
    BOARD_TABS.applications,
    BOARD_TABS.board,
  ]);
  return parseDutyBoard(sheet, applications, board, baseYear);
}

/** 날짜목록·타임테이블을 읽을 범위: 연결된 시트에 `탭`이 있으면 그 탭, 없으면 첫 탭 */
export function sheetTabRange(sheet: Pick<LinkedSheet, "tab">): string {
  return sheet.tab ? `${tabRange(sheet.tab)}!${FIRST_TAB_RANGE}` : FIRST_TAB_RANGE;
}

/** 날짜목록형 시트 하나 (`탭` 또는 첫 탭). baseYear = baseYearOf(settings) */
export async function readDateList(sheet: LinkedSheet, baseYear: number): Promise<DutyBoard> {
  const [rows] = await readRanges(sheet.sheetId, [sheetTabRange(sheet)]);
  return parseDateList(sheet, rows, baseYear);
}

/** 배치표·날짜목록 시트를 종류에 맞게 읽는다 */
export function readBoard(sheet: LinkedSheet, baseYear: number): Promise<DutyBoard> {
  return sheet.kind === "날짜목록" ? readDateList(sheet, baseYear) : readDutyBoard(sheet, baseYear);
}

/** 동방 타임테이블 (`탭` 또는 첫 탭, 주차 라벨은 G1) */
export async function readRoomWeek(sheet: LinkedSheet): Promise<RoomWeek> {
  const [rows] = await readRanges(sheet.sheetId, [sheetTabRange(sheet)]);
  return parseRoomWeek(sheet, rows);
}

/* ------------------------------------------------------------ 전체 스냅샷 */

/**
 * GET /api/sheets 가 돌려주는 전체 스냅샷.
 * 구글 API 호출 = 시스템 시트 1 + **파일 수**만큼 (같은 파일에 든 시트들은 batchGet 한 번으로 같이 읽음).
 * 구글 시트 읽기 한도는 서비스 계정당 분당 60회라, 시트가 늘어도 호출 수가 늘지 않게 파일별로 묶는다.
 */
export async function readClubSnapshot(): Promise<ClubSnapshot> {
  const system = await readSystem();
  const baseYear = baseYearOf(system.settings);
  // 배치표·날짜목록은 연결된 시트 순서 그대로
  const boardSheets = system.linkedSheets.filter((s) => s.kind !== "타임테이블" && s.sheetId);
  const roomSheet = system.linkedSheets.find((s) => s.kind === "타임테이블" && s.sheetId);
  const sheets = roomSheet ? [...boardSheets, roomSheet] : boardSheets;

  // 시트마다 읽을 범위 → 파일별로 모아 batchGet 한 번씩
  const rangesOf = (sheet: LinkedSheet): string[] =>
    sheet.kind === "배치표" ? [tabRange(BOARD_TABS.applications), tabRange(BOARD_TABS.board)] : [sheetTabRange(sheet)];
  const byFile = new Map<string, string[]>();
  for (const sheet of sheets) {
    const list = byFile.get(sheet.sheetId) ?? [];
    for (const r of rangesOf(sheet)) if (!list.includes(r)) list.push(r);
    byFile.set(sheet.sheetId, list);
  }
  const fileRows = new Map<string, Map<string, Rows>>();
  await Promise.all(
    [...byFile].map(async ([fileId, ranges]) => {
      const rows = await readRanges(fileId, ranges);
      fileRows.set(fileId, new Map(ranges.map((r, i) => [r, rows[i]])));
    }),
  );
  const rowsOf = (sheet: LinkedSheet): Rows[] => rangesOf(sheet).map((r) => fileRows.get(sheet.sheetId)?.get(r) ?? []);

  const boards = boardSheets.map((sheet) => {
    const rows = rowsOf(sheet);
    return sheet.kind === "날짜목록"
      ? parseDateList(sheet, rows[0], baseYear)
      : parseDutyBoard(sheet, rows[0], rows[1], baseYear);
  });
  const room = roomSheet ? parseRoomWeek(roomSheet, rowsOf(roomSheet)[0]) : null;

  return {
    // currentWeek = 동방 G1 (v0.4). G1이 비었으면 예전 설정값
    settings: { ...system.settings, currentWeek: room?.label || system.settings.currentWeek },
    members: system.members,
    boards,
    room,
    docs: system.docs,
    notifications: system.notifications,
    swaps: system.swaps,
    fetchedAt: new Date().toISOString(),
  };
}
