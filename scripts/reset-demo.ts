/**
 * 진짜 구글 시트를 시연 처음 상태(lib/mock/snapshot.ts = seed)로 되돌린다.
 *
 *   npm run reset-demo            # 바꿀 칸만 보여 줌 (쓰지 않음)
 *   npm run reset-demo -- --yes   # 실제로 쓰고, 끝나면 compare-snapshot 으로 차이 없음 확인
 *
 * - 배치표 시트(`배치표` 탭) 자리 칸, 날짜목록 시트(첫 탭) C열, 타임테이블 시트(첫 탭) 요일 칸을 mock 값으로.
 *   값만 RAW 로 쓰고 서식(색·테두리)은 건드리지 않는다. 신청 탭·배치 횟수(수식)는 그대로.
 * - 시스템 시트 `알림함`·`교환요청`은 머리글 아래 줄의 값을 모두 지운다.
 * - 시트 생성(T7)으로 생긴 것: `새시트파일`의 첫 탭 말고 다른 탭을 모두 지우고,
 *   `연결된 시트`에서 처음 3줄(찬양·아침묵상·동방) 아래로 추가된 줄을 지운다. 되돌리기는 처음 3줄 시트만.
 * - 칸 위치는 lib/sheets/write.ts 와 같은 규칙으로 찾는다(머리글 / 월·일 / 요일·시각).
 */
import { execSync } from "node:child_process";
import type { sheets_v4 } from "googleapis";
import type { DutyBoard, LinkedSheet, RoomWeek } from "@/lib/types";
import { mockSnapshot } from "@/lib/mock/snapshot";
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";
import { readLinkedSheets, readSettings, SYSTEM_TABS } from "@/lib/sheets/read";
import { cellToTime, columnLetter, isSameDay } from "@/lib/sheets/write";

process.loadEnvFile(".env.local");

type Cell = string | number | boolean | null | undefined;

interface CellChange {
  spreadsheetId: string;
  sheet: string; // 보여 줄 이름
  range: string; // 'tab'!C5
  current: string | null;
  target: string | null;
}

interface RowClear {
  tab: string;
  rows: number; // 지울 줄 수 (값이 있는 줄)
}

const a1Tab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

function text(value: Cell): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

async function tabTitles(sheets: sheets_v4.Sheets, spreadsheetId: string): Promise<string[]> {
  const { data } = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties.title" });
  return (data.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean);
}

async function readRows(sheets: sheets_v4.Sheets, spreadsheetId: string, range: string): Promise<Cell[][]> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return (res.data.values ?? []) as Cell[][];
}

/* ------------------------------------------------ 배치표형 (`배치표` 탭) */

async function planGrid(sheets: sheets_v4.Sheets, linked: LinkedSheet, mock: DutyBoard): Promise<CellChange[]> {
  const titles = await tabTitles(sheets, linked.sheetId);
  const tab = titles.includes("배치표") ? "배치표" : titles[0];
  const rows = await readRows(sheets, linked.sheetId, `${a1Tab(tab)}!A1:Z200`);
  const header = rows.findIndex((r) => text(r[0]) === "역할" && text(r[1]) === "순번");
  if (header < 0) throw new Error(`${linked.name}: '역할 | 순번' 머리글을 찾지 못했어요.`);

  const changes: CellChange[] = [];
  for (const slot of mock.slots) {
    let row = -1;
    for (let r = header + 1; r < rows.length; r++) {
      const role = text(rows[r]?.[0]);
      if (role === null || role === "이름") break;
      const seq = text(rows[r]?.[1]) === null ? null : Number(rows[r]?.[1]);
      if (role === slot.role && seq === slot.seq) row = r;
    }
    if (row < 0) throw new Error(`${linked.name}: '${slot.role} ${slot.seq ?? ""}' 자리를 찾지 못했어요.`);
    mock.dates.forEach((date, i) => {
      const col = rows[header].findIndex((v, c) => c >= 2 && isSameDay(v, date));
      if (col < 0) throw new Error(`${linked.name}: ${date} 날짜 열이 없어요.`);
      const current = text(rows[row]?.[col]);
      const target = slot.assignees[i];
      if (current !== target) {
        changes.push({
          spreadsheetId: linked.sheetId,
          sheet: linked.name,
          range: `${a1Tab(tab)}!${columnLetter(col)}${row + 1}`,
          current,
          target,
        });
      }
    });
  }
  return changes;
}

/* ---------------------------------------------- 날짜목록형 (`탭` 또는 첫 탭 C열) */

async function planList(sheets: sheets_v4.Sheets, linked: LinkedSheet, mock: DutyBoard): Promise<CellChange[]> {
  const tab = linked.tab ?? (await tabTitles(sheets, linked.sheetId))[0];
  const rows = await readRows(sheets, linked.sheetId, `${a1Tab(tab)}!A1:Z300`);
  // 줄마다 월·일 (write.ts locateList 와 같은 규칙: A열 "N월"을 따라가고 B열 "8 화")
  const rowOf = new Map<string, number>();
  let month: number | null = null;
  rows.forEach((r, i) => {
    const m = text(r?.[0])?.match(/(\d{1,2})\s*월/);
    if (m) month = Number(m[1]);
    const day = text(r?.[1])?.match(/^(\d{1,2})\s*[월화수목금토일]/);
    if (day && month !== null) rowOf.set(`${month}-${Number(day[1])}`, i);
  });

  const changes: CellChange[] = [];
  mock.dates.forEach((date, i) => {
    const key = `${Number(date.slice(5, 7))}-${Number(date.slice(8, 10))}`;
    const row = rowOf.get(key);
    if (row === undefined) throw new Error(`${linked.name}: ${date} 줄을 찾지 못했어요.`);
    const current = text(rows[row]?.[2]);
    const target = mock.slots[0]?.assignees[i] ?? null;
    if (current !== target) {
      changes.push({ spreadsheetId: linked.sheetId, sheet: linked.name, range: `${a1Tab(tab)}!C${row + 1}`, current, target });
    }
  });
  return changes;
}

/* ---------------------------------------------- 타임테이블형 (첫 탭) */

async function planRoom(sheets: sheets_v4.Sheets, linked: LinkedSheet, mock: RoomWeek): Promise<CellChange[]> {
  const tab = linked.tab ?? (await tabTitles(sheets, linked.sheetId))[0];
  const rows = await readRows(sheets, linked.sheetId, `${a1Tab(tab)}!A1:H40`);
  const dayRow = rows.findIndex((r) => r.some((v) => text(v) === "월") && r.some((v) => text(v) === "금"));
  if (dayRow < 0) throw new Error(`${linked.name}: 요일 머리글을 찾지 못했어요.`);

  const changes: CellChange[] = [];
  mock.times.forEach((time, t) => {
    const row = rows.findIndex((r, i) => i > dayRow && cellToTime(r[0]) === time);
    if (row < 0) throw new Error(`${linked.name}: ${time} 줄을 찾지 못했어요.`);
    mock.days.forEach((day, d) => {
      const col = rows[dayRow].findIndex((v) => text(v) === day);
      if (col < 0) throw new Error(`${linked.name}: '${day}' 열을 찾지 못했어요.`);
      const current = text(rows[row]?.[col]);
      const target = mock.cells[t][d];
      if (current !== target) {
        changes.push({
          spreadsheetId: linked.sheetId,
          sheet: linked.name,
          range: `${a1Tab(tab)}!${columnLetter(col)}${row + 1}`,
          current,
          target,
        });
      }
    });
  });
  return changes;
}

/* ---------------------------------------------- 시스템 시트 줄 지우기 */

async function planClear(sheets: sheets_v4.Sheets, systemId: string, tab: string): Promise<RowClear> {
  const rows = await readRows(sheets, systemId, `${a1Tab(tab)}!A2:Z`);
  return { tab, rows: rows.filter((r) => r.some((v) => text(v) !== null)).length };
}

/* ---------------------------------------------- 시트 생성으로 생긴 것 지우기 */

/** 처음부터 연결된 시트 줄 수 (찬양·아침묵상·동방) — 그 아래 줄은 시트 생성으로 추가된 것 */
const BASE_LINKED_ROWS = 3;

interface SheetCleanup {
  /** 새시트파일에서 지울 탭 (첫 탭 제외) */
  tabs: { fileId: string; gid: number; title: string }[];
  /** 연결된 시트에서 지울 줄 (1부터, 머리글 = 1) */
  linkedRows: { gid: number; from: number; to: number; names: string[] } | null;
}

async function planCleanup(
  sheets: sheets_v4.Sheets,
  systemId: string,
  newSheetFileId: string | undefined,
): Promise<SheetCleanup> {
  const tabs: SheetCleanup["tabs"] = [];
  if (newSheetFileId) {
    const { data } = await sheets.spreadsheets.get({ spreadsheetId: newSheetFileId, fields: "sheets.properties" });
    for (const s of (data.sheets ?? []).slice(1)) {
      tabs.push({ fileId: newSheetFileId, gid: s.properties?.sheetId ?? -1, title: s.properties?.title ?? "" });
    }
  }

  const rows = await readRows(sheets, systemId, `${a1Tab(SYSTEM_TABS.linkedSheets)}!A1:Z`);
  let last = rows.length; // 값이 있는 마지막 줄 (1부터)
  while (last > 0 && !rows[last - 1]?.some((v) => text(v) !== null)) last--;
  const from = BASE_LINKED_ROWS + 2; // 머리글 1줄 + 처음 3줄 다음
  let linkedRows: SheetCleanup["linkedRows"] = null;
  if (last >= from) {
    const { data } = await sheets.spreadsheets.get({ spreadsheetId: systemId, fields: "sheets.properties" });
    const gid = data.sheets?.find((s) => s.properties?.title === SYSTEM_TABS.linkedSheets)?.properties?.sheetId;
    if (gid === undefined || gid === null) throw new Error(`${SYSTEM_TABS.linkedSheets} 탭을 찾지 못했어요.`);
    const names = rows.slice(from - 1, last).map((r) => text(r[0]) ?? "(이름 없음)");
    linkedRows = { gid, from, to: last, names };
  }
  return { tabs, linkedRows };
}

/* ------------------------------------------------------------ 실행 */

async function main() {
  const yes = process.argv.includes("--yes");
  const sheets = getSheetsClient();
  const systemId = getSystemSpreadsheetId();
  const settings = await readSettings();
  const cleanup = await planCleanup(sheets, systemId, settings.newSheetFileId);
  // 되돌리기는 처음 3줄 시트만 (시트 생성으로 추가된 줄은 아래에서 지움)
  const linked = (await readLinkedSheets()).slice(0, BASE_LINKED_ROWS);

  const changes: CellChange[] = [];
  const mockBoards = [...mockSnapshot.boards];
  for (const sheet of linked) {
    if (!sheet.sheetId) continue;
    if (sheet.kind === "타임테이블") {
      if (mockSnapshot.room?.sheet.category === sheet.category) {
        changes.push(...(await planRoom(sheets, sheet, mockSnapshot.room)));
      } else console.warn(`건너뜀: ${sheet.name} (mock 에 같은 타임테이블 없음)`);
      continue;
    }
    const mock = mockBoards.find((b) => b.sheet.category === sheet.category && b.sheet.kind === sheet.kind);
    if (!mock) {
      console.warn(`건너뜀: ${sheet.name} (mock 에 '${sheet.category}' ${sheet.kind} 없음)`);
      continue;
    }
    changes.push(...(await (sheet.kind === "날짜목록" ? planList : planGrid)(sheets, sheet, mock)));
  }
  const clears = await Promise.all(
    [SYSTEM_TABS.notifications, SYSTEM_TABS.swaps].map((tab) => planClear(sheets, systemId, tab)),
  );

  // --- 보여 주기 ---
  console.log("시연 처음 상태로 되돌리기 (기준: lib/mock/snapshot.ts)\n");
  const bySheet = new Map<string, CellChange[]>();
  for (const c of changes) bySheet.set(c.sheet, [...(bySheet.get(c.sheet) ?? []), c]);
  for (const sheet of linked.filter((s) => s.sheetId)) {
    const list = bySheet.get(sheet.name) ?? [];
    console.log(`- ${sheet.name}: 바꿀 칸 ${list.length}개`);
    for (const c of list) console.log(`    ${c.range}  '${c.current ?? "빈칸"}' → '${c.target ?? "빈칸"}'`);
  }
  for (const c of clears) console.log(`- 시스템 시트 ${c.tab}: 지울 줄 ${c.rows}개`);
  console.log(
    `- 새시트파일: 지울 탭 ${cleanup.tabs.length}개${cleanup.tabs.length ? ` (${cleanup.tabs.map((t) => t.title).join(", ")})` : ""}`,
  );
  const extra = cleanup.linkedRows;
  console.log(
    `- 시스템 시트 ${SYSTEM_TABS.linkedSheets}: 지울 줄 ${extra ? extra.to - extra.from + 1 : 0}개${extra ? ` (${extra.names.join(", ")})` : ""}`,
  );
  const total =
    changes.length +
    clears.reduce((n, c) => n + c.rows, 0) +
    cleanup.tabs.length +
    (extra ? extra.to - extra.from + 1 : 0);
  console.log(`\n합계: 칸 ${changes.length}개 + 줄·탭 ${total - changes.length}개`);

  if (!yes) {
    console.log("\n쓰지 않았어요. 실제로 되돌리려면: npm run reset-demo -- --yes");
    return;
  }

  // --- 쓰기 ---
  // 시트 생성으로 생긴 것 먼저: 연결된 시트 줄 → 새시트파일 탭 (줄이 남은 채 탭만 없으면 화면 읽기가 실패하므로)
  if (extra) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: systemId,
      requestBody: {
        requests: [
          { deleteDimension: { range: { sheetId: extra.gid, dimension: "ROWS", startIndex: extra.from - 1, endIndex: extra.to } } },
        ],
      },
    });
  }
  if (cleanup.tabs.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: cleanup.tabs[0].fileId,
      requestBody: { requests: cleanup.tabs.map((t) => ({ deleteSheet: { sheetId: t.gid } })) },
    });
  }
  const byFile = new Map<string, CellChange[]>();
  for (const c of changes) byFile.set(c.spreadsheetId, [...(byFile.get(c.spreadsheetId) ?? []), c]);
  for (const [spreadsheetId, list] of byFile) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: list.map((c) => ({ range: c.range, values: [[c.target ?? ""]] })),
      },
    });
  }
  const toClear = clears.filter((c) => c.rows > 0);
  if (toClear.length) {
    await sheets.spreadsheets.values.batchClear({
      spreadsheetId: systemId,
      requestBody: { ranges: toClear.map((c) => `${a1Tab(c.tab)}!A2:Z`) },
    });
  }
  console.log(total ? "\n되돌렸어요. 시트와 mock 을 비교할게요.\n" : "\n바꿀 것이 없었어요. 시트와 mock 을 비교할게요.\n");

  execSync("npm run --silent compare-snapshot", { stdio: "inherit" });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
