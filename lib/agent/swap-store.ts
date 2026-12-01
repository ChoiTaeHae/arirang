/**
 * 교환 요청 상태 맞추기 (서버 전용) — 읽을 때 만료 처리 (tasks.md 3.5)
 *
 * 예약 작업을 따로 돌리지 않는다. 교환요청 탭을 읽는 순간(채팅·확인·수락/거절)
 * 생성 후 24시간이 지난 '대기' 요청을 '만료'로 바꾸고 요청자에게 알린다.
 */
import type { sheets_v4 } from "googleapis";
import type { ClubSnapshot, SwapRequest } from "@/lib/types";
import { appendNotifications } from "@/lib/sheets/write";
import { invalidateSnapshot } from "@/lib/sheets/snapshot-cache";
import { readSwapTable, updateSwapRows, type SwapTable } from "@/lib/sheets/swaps";
import { expireNotifications, expiredRequests } from "./tools/swap";

export interface SwapState {
  table: SwapTable;
  /** 만료 처리 뒤 아직 '대기'인 요청 */
  pending: SwapRequest[];
}

export async function syncSwaps(
  sheets: sheets_v4.Sheets,
  systemSpreadsheetId: string,
  snapshot: ClubSnapshot,
  now: Date = new Date(),
): Promise<SwapState> {
  const table = await readSwapTable(sheets, systemSpreadsheetId);
  const expired = expiredRequests(
    table.rows.map((r) => r.request),
    now,
  );

  if (expired.length) {
    const ids = new Set(expired.map((r) => r.id));
    const updates = table.rows
      .filter((r) => ids.has(r.request.id))
      .map((r) => ({ row: r.row, request: { ...r.request, status: "만료" as const, decidedAt: now.toISOString() } }));
    await updateSwapRows(sheets, systemSpreadsheetId, table.header, updates);
    await appendNotifications(
      sheets,
      systemSpreadsheetId,
      expired.flatMap((r) => expireNotifications(snapshot, r, now)),
    );
    for (const u of updates) {
      const row = table.rows.find((r) => r.row === u.row);
      if (row) row.request = u.request;
    }
    invalidateSnapshot();
  }

  return { table, pending: table.rows.map((r) => r.request).filter((r) => r.status === "대기") };
}
