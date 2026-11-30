/**
 * 시스템 시트 `교환요청` 탭 읽기·쓰기 (태해, T4)
 *
 * 머리글: id | 시트 | 요청자 | 요청자날짜 | 상대 | 상대날짜 | 상태 | 생성시각 | 처리시각 (data-schema.md v0.4)
 * 머리글 순서를 읽어서 맞추므로 열 순서가 바뀌어도 된다. 값은 RAW로 쓴다.
 */
import type { sheets_v4 } from "googleapis";
import type { SwapRequest, SwapStatus } from "@/lib/types";
import { SWAP_STATUSES } from "@/lib/types";

type Sheets = sheets_v4.Sheets;
type Cell = string | number | boolean | null | undefined;

const TAB = "교환요청";
const RANGE = `'${TAB}'`;

const FIELDS: Record<string, keyof SwapRequest> = {
  id: "id",
  시트: "sheet",
  요청자: "from",
  요청자날짜: "fromDate",
  상대: "to",
  상대날짜: "toDate",
  상태: "status",
  생성시각: "createdAt",
  처리시각: "decidedAt",
};

function text(v: Cell): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** 시트에 적힌 요청 하나 + 몇 번째 줄인지 (1부터) */
export interface SwapRow {
  request: SwapRequest;
  row: number;
}

export interface SwapTable {
  header: string[];
  rows: SwapRow[];
}

export async function readSwapTable(sheets: Sheets, spreadsheetId: string): Promise<SwapTable> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${RANGE}!A1:Z500`,
    valueRenderOption: "FORMATTED_VALUE",
  });
  const [head = [], ...body] = (res.data.values ?? []) as Cell[][];
  const header = head.map((h) => text(h) ?? "");
  const col = (name: string) => header.indexOf(name);

  const rows: SwapRow[] = [];
  body.forEach((r, i) => {
    const get = (name: string) => text(r[col(name)]);
    const id = get("id");
    const status = get("상태") as SwapStatus | null;
    if (!id || !status || !SWAP_STATUSES.includes(status)) return;
    rows.push({
      row: i + 2,
      request: {
        id,
        sheet: (get("시트") ?? "") as SwapRequest["sheet"],
        from: get("요청자") ?? "",
        fromDate: get("요청자날짜") ?? "",
        to: get("상대") ?? "",
        toDate: get("상대날짜") ?? "",
        status,
        createdAt: get("생성시각") ?? "",
        decidedAt: get("처리시각"),
      },
    });
  });
  return { header, rows };
}

function toRow(header: string[], r: SwapRequest): string[] {
  return header.map((h) => {
    const key = FIELDS[h];
    const v = key ? r[key] : null;
    return v === null || v === undefined ? "" : String(v);
  });
}

export async function appendSwapRequest(
  sheets: Sheets,
  spreadsheetId: string,
  header: string[],
  request: SwapRequest,
): Promise<void> {
  if (!header.includes("id")) throw new Error(`${TAB} 탭 머리글을 읽지 못했어요.`);
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${RANGE}!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [toRow(header, request)] },
  });
}

/** 여러 요청의 상태·처리시각을 한 번에 바꾼다 */
export async function updateSwapRows(
  sheets: Sheets,
  spreadsheetId: string,
  header: string[],
  updates: { row: number; request: SwapRequest }[],
): Promise<void> {
  if (updates.length === 0) return;
  const lastCol = String.fromCharCode(64 + Math.min(header.length, 26));
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "RAW",
      data: updates.map((u) => ({ range: `${RANGE}!A${u.row}:${lastCol}${u.row}`, values: [toRow(header, u.request)] })),
    },
  });
}
