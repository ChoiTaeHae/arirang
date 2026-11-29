/**
 * 시트 쓰기 (태해) — 배치표 칸, 동방 칸, 알림함 줄
 *
 * - 시트 클라이언트는 인자로 받는다. 인증(lib/sheets/client.ts)은 시호 담당이라
 *   여기서 직접 만들지 않는다: `writeDutyCell(getSheetsClient(), …)` 처럼 부르면 된다.
 * - 읽기 파서(lib/sheets/read.ts) 내부 구조에 기대지 않는다. 쓰기 직전에 그 탭을 다시 읽어
 *   머리글로 칸 위치를 찾고, 지금 값이 제안 때의 `before`와 같을 때만 쓴다
 *   (그 사이 누가 시트를 고쳤으면 덮어쓰지 않고 거절).
 * - 값은 RAW로 쓴다. 이름 칸에 "=..." 같은 수식이 들어가지 않게.
 * - 시트 구조는 docs/data-schema.md v0.3 / seed/*.xlsx 기준.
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

/* ------------------------------------------------------- 배치표 칸 (찬양·아침묵상) */

export interface DutyCellWrite {
  date: DateString;
  role: string;
  seq: number | null;
  /** 지금 시트에 있어야 하는 값 (null = 빈칸) */
  before: string | null;
  /** 새로 쓸 값 (null = 비우기) */
  after: string | null;
}

/**
 * 배치표 탭에서 (날짜, 역할, 순번) 칸을 찾아 after 로 바꾼다.
 * 머리글 행 = A열 "역할", B열 "순번"인 행. 그 아래 행들이 자리, "이름" 행부터는 배치 횟수 표.
 */
export async function writeDutyCell(
  sheets: Sheets,
  spreadsheetId: string,
  write: DutyCellWrite,
  tab = "배치표",
): Promise<WriteResult> {
  const rows = await readTab(sheets, spreadsheetId, `${a1Tab(tab)}!A1:Z80`);
  const headerRow = rows.findIndex((r) => text(r[0]) === "역할" && text(r[1]) === "순번");
  if (headerRow < 0) return { ok: false, reason: `${tab} 탭에서 '역할 | 순번' 머리글을 찾지 못했어요.` };

  const col = rows[headerRow].findIndex((v, i) => i >= 2 && cellToDate(v) === write.date);
  if (col < 0) return { ok: false, reason: `${tab} 탭에 ${write.date} 날짜 열이 없어요.` };

  let row = -1;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const role = text(rows[r]?.[0]);
    if (role === null || role === "이름") break; // 자리 목록 끝
    const seqCell = rows[r]?.[1];
    const seq = text(seqCell) === null ? null : Number(seqCell);
    if (role === write.role && seq === write.seq) {
      row = r;
      break;
    }
  }
  if (row < 0) {
    const label = write.seq === null ? write.role : `${write.role} ${write.seq}`;
    return { ok: false, reason: `${tab} 탭에서 '${label}' 자리를 찾지 못했어요.` };
  }

  const current = text(rows[row]?.[col]);
  if (current !== write.before) {
    return {
      ok: false,
      reason: `시트의 그 칸이 지금 '${current ?? "빈칸"}'이라 바꾸지 않았어요. (예상: '${write.before ?? "빈칸"}')`,
    };
  }

  const range = `${a1Tab(tab)}!${columnLetter(col)}${row + 1}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: "RAW",
    requestBody: { values: [[write.after ?? ""]] },
  });
  return { ok: true, ranges: [range] };
}

/* ---------------------------------------------------------- 동방 칸 (P1) */

export interface RoomCellWrite {
  day: Weekday;
  time: TimeString;
  before: string | null;
  after: string | null;
}

/**
 * 동방 타임테이블 탭(예: "12월 2주차")에서 여러 칸을 한 번에 쓴다.
 * 2행 = 요일 머리글, A열 = 시간. 한 칸이라도 before 와 다르면 아무것도 쓰지 않는다.
 */
export async function writeRoomCells(
  sheets: Sheets,
  spreadsheetId: string,
  tab: string,
  writes: RoomCellWrite[],
): Promise<WriteResult> {
  if (writes.length === 0) return { ok: true, ranges: [] };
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
      return { ok: false, reason: `${w.day} ${w.time} 칸이 지금 '${current ?? "빈칸"}'이라 예약하지 않았어요.` };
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
