/**
 * 확인받은 변경 실행 — executeAction
 *
 * 사용자가 확인 카드에서 "변경하고 알림 보내기"를 누른 뒤에만 부른다 (/api/chat 이 LLM을 거치지 않고 직접 호출).
 * LLM 도구 목록에는 이 함수를 넣지 않는다 → 확인 없이 시트가 바뀌는 길이 없음.
 *
 * 순서: 칸 기록(제안 때 값과 다르면 거절) → 알림함 줄 추가
 */
import type { sheets_v4 } from "googleapis";
import type { AgentAction, ClubSnapshot } from "@/lib/types";
import { appendNotifications, writeDutyCell, writeRoomCells } from "@/lib/sheets/write";
import { findBoard } from "./duties";

export interface ExecuteOptions {
  /** 시스템 시트 ID (알림함이 있는 곳) — process.env.SPREADSHEET_ID */
  systemSpreadsheetId: string;
}

export async function executeAction(
  sheets: sheets_v4.Sheets,
  snapshot: ClubSnapshot,
  action: AgentAction,
  { systemSpreadsheetId }: ExecuteOptions,
): Promise<AgentAction> {
  if (!action.ok) return action;
  const failed = (reason: string): AgentAction => ({ ...action, ok: false, reason, notifications: [] });

  // 1) 배치표 칸
  for (const cell of action.changedCells.filter((c) => c.category !== "동방")) {
    const board = findBoard(snapshot, cell.category);
    if (!board?.sheet.sheetId) return failed(`${cell.category} 시트가 연결되어 있지 않아요.`);
    if (!cell.date || !cell.role) return failed("바꿀 칸 정보가 부족해요.");
    const res = await writeDutyCell(sheets, board.sheet.sheetId, {
      date: cell.date,
      role: cell.role,
      seq: cell.seq ?? null,
      before: cell.before,
      after: cell.after,
    });
    if (!res.ok) return failed(res.reason ?? "시트에 쓰지 못했어요.");
  }

  // 2) 동방 칸 (P1)
  const roomCells = action.changedCells.filter((c) => c.category === "동방");
  if (roomCells.length) {
    const room = snapshot.room;
    if (!room?.sheet.sheetId) return failed("동방 시트가 연결되어 있지 않아요.");
    const res = await writeRoomCells(
      sheets,
      room.sheet.sheetId,
      room.label,
      roomCells.map((c) => ({ day: c.day!, time: c.time!, before: c.before, after: c.after })),
    );
    if (!res.ok) return failed(res.reason ?? "동방 시트에 쓰지 못했어요.");
  }

  // 3) 알림함
  const sent = await appendNotifications(sheets, systemSpreadsheetId, action.notifications);
  if (!sent.ok) {
    // 칸은 이미 바뀌었으므로 실패로 돌리지 않고 사유만 남김
    return { ...action, notifications: [], reason: `시트는 바꿨지만 알림을 남기지 못했어요: ${sent.reason}` };
  }
  return action;
}
