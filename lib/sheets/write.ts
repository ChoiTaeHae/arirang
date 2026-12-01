/**
 * 시트 쓰기 (태해) — 배치표·날짜목록 칸, 타임테이블 칸, 알림함 줄
 *
 * - 시트 클라이언트는 인자로 받는다. 인증(lib/sheets/client.ts)은 시호 담당이라
 *   여기서 직접 만들지 않는다: `writeDutyCell(getSheetsClient(), …)` 처럼 부르면 된다.
 * - 읽기 파서(lib/sheets/read.ts) 내부 구조에 기대지 않는다. 쓰기 직전에 그 탭을 다시 읽어
 *   머리글로 칸 위치를 찾고, 지금 값이 제안 때의 `before`와 같을 때만 쓴다
 *   (그 사이 누가 시트를 고쳤으면 덮어쓰지 않고 거절).
 * - 값은 RAW로 쓴다. 이름 칸에 "=..." 같은 수식이 들어가지 않게.
 * - 시트 구조는 docs/data-schema.md v0.4 / seed/*.xlsx 기준.
 */
import type { sheets_v4 } from "googleapis";
import type { DateString, Notification, TimeString, Weekday } from "@/lib/types";

type Sheets = sheets_v4.Sheets;
type Cell = string | number | boolean | null | undefined;

export interface WriteResult {
  ok: boolean;
  /** 실패 사유 (사람이 읽을 문구) */
  reason?: string;
  /** 실제로 쓴 범위들 — 디버깅용 */
  ranges?: string[];
}

/* ------------------------------------------------------------ 공통 도우미 */

function a1Tab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

/** 0 → "A", 25 → "Z", 26 → "AA" */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 시트 날짜 일련번호(46350 = 2026-11-24) → "2026-11-24". 문자열 날짜도 받아 준다 */
export function cellToDate(value: Cell): DateString | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = Math.round(value) * 86_400_000 + Date.UTC(1899, 11, 30);
    return new Date(ms).toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const m = value.trim().match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  return null;
}

/** 0.375 → "09:00", "9:00" → "09:00" */
export function cellToTime(value: Cell): TimeString | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const minutes = Math.round((value % 1) * 24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  if (typeof value === "string") {
    const m = value.trim().match(/^(\d{1,2}):(\d{2})/);
    if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;
  }
  return null;
}

function text(value: Cell): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

async function readTab(sheets: Sheets, spreadsheetId: string, range: string): Promise<Cell[][]> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return (res.data.values ?? []) as Cell[][];
}

/* ------------------------------------------- 날짜 칸 맞추기 (연도 없는 머리글) */

/** "2026-12-08" → [12, 8] */
function monthDay(date: DateString): [number, number] {
  return [Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

/**
 * 머리글 칸이 그 날짜인지. v0.4 머리글은 "12/8 (화)"처럼 연도가 없으므로 월·일만 비교한다.
 * 날짜 일련번호나 "2026-12-08" 같은 전체 날짜도 받아 준다.
 */
export function isSameDay(value: Cell, date: DateString): boolean {
  const full = cellToDate(value);
  if (full) return full === date;
  const m = typeof value === "string" ? value.trim().match(/^(\d{1,2})\s*\/\s*(\d{1,2})/) : null;
  if (!m) return false;
  const [mm, dd] = monthDay(date);
  return Number(m[1]) === mm && Number(m[2]) === dd;
}

/** 파일의 탭 이름 목록 */
async function tabTitles(sheets: Sheets, spreadsheetId: string): Promise<string[]> {
  const { data } = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties.title" });
  return (data.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean);
}

/* -------------------------------------------- 배치표·날짜목록 칸 (대표 선택 · 당사자 교환) */

export interface DutyCellWrite {
  date: DateString;
  role: string;
  seq: number | null;
  /** 지금 시트에 있어야 하는 값 (null = 빈칸) */
  before: string | null;
  /** 새로 쓸 값 (null = 비우기) */
  after: string | null;
}

interface Located {
  range: string;
  current: string | null;
}

/**
 * 배치표형: 머리글 행 = A열 "역할", B열 "순번", C열부터 날짜. 그 아래 행들이 자리, "이름" 행부터는 배치 횟수 표.
 */
function locateGrid(rows: Cell[][], headerRow: number, tab: string, w: DutyCellWrite): Located | string {
  const col = rows[headerRow].findIndex((v, i) => i >= 2 && isSameDay(v, w.date));
  if (col < 0) return `${tab} 탭에 ${w.date} 날짜 열이 없어요.`;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const role = text(rows[r]?.[0]);
    if (role === null || role === "이름") break; // 자리 목록 끝
    const seqCell = rows[r]?.[1];
    const seq = text(seqCell) === null ? null : Number(seqCell);
    if (role === w.role && seq === w.seq) {
      return { range: `${a1Tab(tab)}!${columnLetter(col)}${r + 1}`, current: text(rows[r]?.[col]) };
    }
  }
  return `${tab} 탭에서 '${w.seq === null ? w.role : `${w.role} ${w.seq}`}' 자리를 찾지 못했어요.`;
}

/**
 * 날짜목록형: 머리글 없음. A열 = 그 달 첫 줄의 "12월 …", B열 = "8 화"(일 + 요일), C열 = 이름.
 * 월은 위에서부터 A열의 "N월"을 따라가며 정한다.
 */
function locateList(rows: Cell[][], tab: string, w: DutyCellWrite): Located | string {
  const [mm, dd] = monthDay(w.date);
  let month: number | null = null;
  for (let r = 0; r < rows.length; r++) {
    const label = text(rows[r]?.[0]);
    const mLabel = label?.match(/(\d{1,2})\s*월/);
    if (mLabel) month = Number(mLabel[1]);
    const day = text(rows[r]?.[1])?.match(/^(\d{1,2})\s*[월화수목금토일]/);
    if (!day || month === null) continue;
    if (month === mm && Number(day[1]) === dd) {
      return { range: `${a1Tab(tab)}!C${r + 1}`, current: text(rows[r]?.[2]) };
    }
  }
  return `${tab} 탭에서 ${mm}월 ${dd}일 줄을 찾지 못했어요.`;
}

/**
 * 쓸 탭 고르기: 연결된 시트에 `탭`이 있으면 그 탭(파일에 없으면 null), 없으면 `prefer` 탭이 있을 때 그것, 아니면 첫 탭
 */
function pickTab(titles: string[], tab: string | undefined, prefer?: string): string | null {
  if (tab) return titles.includes(tab) ? tab : null;
  if (prefer && titles.includes(prefer)) return prefer;
  return titles[0] ?? null;
}

/**
 * (날짜, 역할, 순번) 칸을 찾아 after 로 바꾼다. 값만 쓰고 색·서식은 건드리지 않는다.
 * 탭: `tab`(연결된 시트 `탭` 열)이 있으면 그 탭, 없으면 `배치표` 탭이 있으면 그것, 없으면 첫 탭.
 * 머리글('역할 | 순번')이 있으면 배치표형, 없으면 날짜목록형으로 찾는다.
 */
export async function writeDutyCell(
  sheets: Sheets,
  spreadsheetId: string,
  write: DutyCellWrite,
  tab?: string,
): Promise<WriteResult> {
  const titles = await tabTitles(sheets, spreadsheetId);
  const target = pickTab(titles, tab, "배치표");
  if (!target) return { ok: false, reason: tab ? `시트에 '${tab}' 탭이 없어요.` : "시트에 탭이 없어요." };
  return writeDutyCellIn(sheets, spreadsheetId, target, write);
}

async function writeDutyCellIn(
  sheets: Sheets,
  spreadsheetId: string,
  tab: string,
  write: DutyCellWrite,
): Promise<WriteResult> {

  const rows = await readTab(sheets, spreadsheetId, `${a1Tab(tab)}!A1:Z200`);
  const headerRow = rows.findIndex((r) => text(r[0]) === "역할" && text(r[1]) === "순번");
  const found = headerRow >= 0 ? locateGrid(rows, headerRow, tab, write) : locateList(rows, tab, write);
  if (typeof found === "string") return { ok: false, reason: found };

  if (found.current !== write.before) {
    return {
      ok: false,
      reason: `시트의 그 칸이 예상과 달라서 바꾸지 않았어요. (지금: '${found.current ?? "빈칸"}', 예상: '${write.before ?? "빈칸"}')`,
    };
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: found.range,
    valueInputOption: "RAW",
    requestBody: { values: [[write.after ?? ""]] },
  });
  return { ok: true, ranges: [found.range] };
}

/* ---------------------------------------------------------- 타임테이블 칸 (빈칸 예약) */

export interface RoomCellWrite {
  day: Weekday;
  time: TimeString;
  before: string | null;
  after: string | null;
}

/**
 * 타임테이블(`tab` 또는 첫 탭, 예: `시트1`)에서 여러 칸을 한 번에 쓴다.
 * 요일 머리글 행(월~금), A열 = 시간. 한 칸이라도 before 와 다르면 아무것도 쓰지 않는다.
 */
export async function writeRoomCells(
  sheets: Sheets,
  spreadsheetId: string,
  writes: RoomCellWrite[],
  tabName?: string,
): Promise<WriteResult> {
  if (writes.length === 0) return { ok: true, ranges: [] };
  const tab = pickTab(await tabTitles(sheets, spreadsheetId), tabName);
  if (!tab) return { ok: false, reason: tabName ? `시트에 '${tabName}' 탭이 없어요.` : "시트에 탭이 없어요." };
  const rows = await readTab(sheets, spreadsheetId, `${a1Tab(tab)}!A1:H40`);

  const dayRow = rows.findIndex((r) => r.some((v) => text(v) === "월") && r.some((v) => text(v) === "금"));
  if (dayRow < 0) return { ok: false, reason: `${tab} 탭에서 요일 머리글을 찾지 못했어요.` };

  const data: { range: string; values: string[][] }[] = [];
  for (const w of writes) {
    const col = rows[dayRow].findIndex((v) => text(v) === w.day);
    const row = rows.findIndex((r, i) => i > dayRow && cellToTime(r[0]) === w.time);
    if (col < 0 || row < 0) return { ok: false, reason: `${tab} 탭에서 ${w.day} ${w.time} 칸을 찾지 못했어요.` };
    const current = text(rows[row]?.[col]);
    if (current !== w.before) {
      return { ok: false, reason: `${w.day} ${w.time} 칸이 이미 차 있어서 예약하지 않았어요. (지금: '${current ?? "빈칸"}')` };
    }
    data.push({ range: `${a1Tab(tab)}!${columnLetter(col)}${row + 1}`, values: [[w.after ?? ""]] });
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data },
  });
  return { ok: true, ranges: data.map((d) => d.range) };
}

/* ---------------------------------------------------------- 알림함 줄 추가 */

/** 알림함 머리글 → Notification 필드 */
const NOTIFICATION_COLUMNS: Record<string, (n: Notification) => string | boolean> = {
  id: (n) => n.id,
  받는사람: (n) => n.to,
  내용: (n) => n.content,
  관련: (n) => n.category,
  날짜: (n) => n.date,
  생성시각: (n) => n.createdAt,
  읽음: (n) => n.read,
  요청id: (n) => n.requestId ?? "",
};

/** 시스템 시트 `알림함` 탭 맨 아래에 알림을 한 줄씩 추가 (머리글 순서를 읽어서 맞춤) */
export async function appendNotifications(
  sheets: Sheets,
  spreadsheetId: string,
  notifications: Notification[],
  tab = "알림함",
): Promise<WriteResult> {
  if (notifications.length === 0) return { ok: true, ranges: [] };
  const [header = []] = await readTab(sheets, spreadsheetId, `${a1Tab(tab)}!1:1`);
  const columns = header.map((h) => NOTIFICATION_COLUMNS[text(h) ?? ""]);
  if (!columns.some(Boolean)) return { ok: false, reason: `${tab} 탭 머리글을 읽지 못했어요.` };

  const values = notifications.map((n) => columns.map((get) => (get ? get(n) : "")));
  const res = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${a1Tab(tab)}!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values },
  });
  return { ok: true, ranges: [res.data.updates?.updatedRange ?? `${tab}`] };
}
