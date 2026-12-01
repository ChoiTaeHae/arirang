/**
 * 확인받은 변경 실행 — executeAction
 *
 * 사용자가 확인 카드에서 확인한 뒤에만 부른다 (/api/chat 이 LLM을 거치지 않고 직접 호출).
 * LLM 도구 목록에는 이 함수를 넣지 않는다 → 확인 없이 시트가 바뀌는 길이 없음.
 *
 * 순서: 칸 기록(제안 때 값과 다르면 거절) → 알림함 줄 추가
 * 어느 시트에 쓸지는 시트 이름이 아니라 스냅샷에서 그 시트가 배치표형(boards)인지 타임테이블(room)인지로 정한다.
 */
import type { sheets_v4 } from "googleapis";
import type { AgentAction, ChangedCell, ClubSnapshot } from "@/lib/types";
import { appendNotifications, writeDutyCell, writeRoomCells } from "@/lib/sheets/write";
import { findBoard } from "./duties";

export interface ExecuteOptions {
  /** 시스템 시트 ID (알림함이 있는 곳) — getSystemSpreadsheetId() */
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

  const boardCells: ChangedCell[] = [];
  const roomCells: ChangedCell[] = [];
  for (const cell of action.changedCells) {
    if (findBoard(snapshot, cell.category)) boardCells.push(cell);
    else if (snapshot.room?.sheet.category === cell.category) roomCells.push(cell);
    else return failed(`${cell.category} 시트가 연결되어 있지 않아요.`);
  }

  // 1) 배치표·날짜목록 칸
  for (const cell of boardCells) {
    const board = findBoard(snapshot, cell.category)!;
    if (!board.sheet.sheetId) return failed(`${cell.category} 시트 ID가 비어 있어요.`);
    if (!cell.date || !cell.role) return failed("바꿀 칸 정보가 부족해요.");
    const res = await writeDutyCell(sheets, board.sheet.sheetId, {
      date: cell.date,
      role: cell.role,
      seq: cell.seq ?? null,
      before: cell.before,
      after: cell.after,
    }, board.sheet.tab);
    if (!res.ok) return failed(res.reason ?? "시트에 쓰지 못했어요.");
  }

  // 2) 타임테이블 칸
  if (roomCells.length) {
    const room = snapshot.room!;
    if (!room.sheet.sheetId) return failed(`${room.sheet.category} 시트 ID가 비어 있어요.`);
    if (roomCells.some((c) => !c.day || !c.time)) return failed("예약할 칸 정보가 부족해요.");
    const res = await writeRoomCells(
      sheets,
      room.sheet.sheetId,
      roomCells.map((c) => ({ day: c.day!, time: c.time!, before: c.before, after: c.after })),
      room.sheet.tab,
    );
    if (!res.ok) return failed(res.reason ?? "시트에 쓰지 못했어요.");
  }

  // 3) 알림함
  const sent = await appendNotifications(sheets, systemSpreadsheetId, action.notifications);
  if (!sent.ok) {
    // 칸은 이미 바뀌었으므로 실패로 돌리지 않고 사유만 남김
    return { ...action, notifications: [], reason: `시트는 바꿨지만 알림을 남기지 못했어요: ${sent.reason}` };
  }
  return action;
}

/** 칸은 안 바꾸고 알림만 보내는 실행 (배치 알림·신청 받기 알림) — 이것도 확인 후에만 */
export async function sendNotifications(
  sheets: sheets_v4.Sheets,
  action: AgentAction,
  { systemSpreadsheetId }: ExecuteOptions,
): Promise<AgentAction> {
  if (!action.ok) return action;
  const sent = await appendNotifications(sheets, systemSpreadsheetId, action.notifications);
  return sent.ok ? action : { ...action, ok: false, notifications: [], reason: sent.reason };
}
