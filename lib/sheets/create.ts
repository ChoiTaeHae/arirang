/**
 * 시트 생성 쓰기 (12/1 T7) — `새시트파일`에 날짜목록형 탭 추가 → 연결된 시트에 한 줄
 *
 * 서비스 계정은 새 파일을 만들 수 없어서(드라이브 용량 0) codev 소유 파일 하나(설정 `새시트파일`)에 탭을 추가한다.
 * 순서: addSheet(탭 이름 = 시트 이름) → 값 쓰기(RAW) → 서식(주마다 위 테두리, 열 너비) → 연결된 시트에 한 줄.
 * 중간에 하나라도 실패하면 만든 탭을 지워 되돌린다 (연결된 시트 줄은 맨 마지막이라 남지 않음).
 *
 * 계산(날짜·돌림 배치·셀 값)은 lib/agent/tools/create-sheet.ts. 여기는 구글에 쓰기만.
 */
import type { sheets_v4 } from "googleapis";
import type { LinkedSheet, NewSheet } from "@/lib/types";
import { dateListValues, weekStartRows } from "@/lib/agent/tools/create-sheet";

type Sheets = sheets_v4.Sheets;

const LINKED_TAB = "연결된 시트";
const a1Tab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** 연결된 시트 머리글 → LinkedSheet 값 */
const LINKED_COLUMNS: Record<string, (s: LinkedSheet) => string> = {
  이름: (s) => s.name,
  종류: (s) => s.kind,
  "변경 방식": (s) => s.mode,
  시트ID: (s) => s.sheetId,
  관련: (s) => s.category,
  탭: (s) => s.tab ?? "",
};

/** 새 탭 주소 */
export function sheetTabUrl(fileId: string, gid: number): string {
  return `https://docs.google.com/spreadsheets/d/${fileId}/edit#gid=${gid}`;
}

export type CreateSheetResult = { ok: true; url: string; gid: number } | { ok: false; reason: string };

export async function createDateListSheet(
  sheets: Sheets,
  {
    fileId,
    systemSpreadsheetId,
    newSheet,
  }: { fileId: string; systemSpreadsheetId: string; newSheet: Pick<NewSheet, "sheet" | "items"> },
): Promise<CreateSheetResult> {
  const tab = newSheet.sheet.tab ?? newSheet.sheet.name;
  const values = dateListValues(newSheet);

  // 0) 같은 이름의 탭이 이미 있으면 만들지 않음 (연결된 시트에서 지운 뒤 탭만 남은 경우 등)
  const { data: file } = await sheets.spreadsheets.get({ spreadsheetId: fileId, fields: "sheets.properties.title" });
  if ((file.sheets ?? []).some((s) => s.properties?.title === tab)) {
    return { ok: false, reason: `시트 파일에 '${tab}' 탭이 이미 있어요. 다른 이름으로 만들어 주세요.` };
  }

  // 1) 탭 추가
  const added = await sheets.spreadsheets.batchUpdate({
    spreadsheetId: fileId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: { title: tab, gridProperties: { rowCount: Math.max(values.length + 10, 30), columnCount: 6 } },
          },
        },
      ],
    },
  });
  const gid = added.data.replies?.[0]?.addSheet?.properties?.sheetId;
  if (gid === undefined || gid === null) return { ok: false, reason: "새 탭을 만들지 못했어요." };

  try {
    // 2) 값 (A 월 표시 · B "8 화" · C 이름)
    await sheets.spreadsheets.values.update({
      spreadsheetId: fileId,
      range: `${a1Tab(tab)}!A1:C${values.length}`,
      valueInputOption: "RAW",
      requestBody: { values },
    });

    // 3) 서식: 주마다 위 테두리 (아침묵상 원본처럼 주 단위로 묶임), 열 너비
    const line = { style: "SOLID", color: { red: 0.6, green: 0.6, blue: 0.6 } };
    const width = (index: number, pixelSize: number): sheets_v4.Schema$Request => ({
      updateDimensionProperties: {
        range: { sheetId: gid, dimension: "COLUMNS", startIndex: index, endIndex: index + 1 },
        properties: { pixelSize },
        fields: "pixelSize",
      },
    });
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: fileId,
      requestBody: {
        requests: [
          width(0, 160),
          width(1, 64),
          width(2, 96),
          ...[0, ...weekStartRows(newSheet.items), values.length].map((row) => ({
            updateBorders: {
              range: { sheetId: gid, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: 0, endColumnIndex: 3 },
              top: line,
            },
          })),
        ],
      },
    });

    // 4) 연결된 시트에 한 줄 (머리글 순서를 읽어서 맞춤). `탭` 열이 없으면 첫 탭을 읽게 되므로 거절
    const head = await sheets.spreadsheets.values.get({
      spreadsheetId: systemSpreadsheetId,
      range: `${a1Tab(LINKED_TAB)}!1:1`,
    });
    const header = ((head.data.values?.[0] ?? []) as unknown[]).map((h) => String(h ?? "").trim());
    if (!header.includes("탭") || !header.includes("시트ID")) {
      throw new Error(`${LINKED_TAB} 탭에 '탭' 열이 없어요.`);
    }
    const row = header.map((h) => LINKED_COLUMNS[h]?.(newSheet.sheet) ?? "");
    await sheets.spreadsheets.values.append({
      spreadsheetId: systemSpreadsheetId,
      range: `${a1Tab(LINKED_TAB)}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [row] },
    });
  } catch (error) {
    console.error("[createDateListSheet] 되돌리기:", error);
    // 만든 탭 지우기 (실패해도 원래 오류를 알림)
    await sheets.spreadsheets
      .batchUpdate({ spreadsheetId: fileId, requestBody: { requests: [{ deleteSheet: { sheetId: gid } }] } })
      .catch((e) => console.error("[createDateListSheet] 탭을 지우지 못했어요:", e));
    const detail = error instanceof Error && /탭/.test(error.message) ? ` (${error.message})` : "";
    return { ok: false, reason: `시트를 만들다 멈춰서 만든 탭을 지웠어요${detail}.` };
  }

  return { ok: true, url: sheetTabUrl(fileId, gid), gid };
}
