import type { AgentAction, ChangedCell, ClubSnapshot, DutySlot } from "@/lib/types";
import { isRoomCategory } from "@/lib/linked-sheets";

/** 배치표의 한 칸(시트 종류 · 날짜 · 역할 · 순번)이 이 ChangedCell 인지 */
export function isDutyCell(
  cell: ChangedCell,
  category: ChangedCell["category"],
  date: string,
  slot: Pick<DutySlot, "role" | "seq">,
): boolean {
  return (
    cell.category === category &&
    cell.date === date &&
    cell.role === slot.role &&
    (cell.seq ?? null) === slot.seq
  );
}

/**
 * 에이전트가 바꾼 칸을 스냅샷에 덮어쓴다.
 *
 * 지금은 가짜 데이터라 "변경하고 알림 보내기"를 눌러도 시트가 실제로 바뀌지 않으므로,
 * 화면에서 이 함수로 결과를 겹쳐 보여 준다. 진짜 /api/sheets 가 붙으면 스냅샷에
 * 이미 바뀐 값이 들어오므로 덮어써도 결과가 같다.
 */
export function applyActions(snapshot: ClubSnapshot, actions: AgentAction[]): ClubSnapshot {
  if (actions.length === 0) return snapshot;
  const next = structuredClone(snapshot);

  for (const action of actions) {
    for (const cell of action.changedCells) {
      // 타임테이블 시트의 칸 (시트 이름이 아니라 snapshot.room 의 시트인지로 구분)
      if (isRoomCategory(next, cell.category)) {
        const room = next.room;
        if (!room || !cell.day || !cell.time) continue;
        const t = room.times.indexOf(cell.time);
        const d = room.days.indexOf(cell.day);
        if (t >= 0 && d >= 0) room.cells[t][d] = cell.after;
        continue;
      }

      const board = next.boards.find((b) => b.sheet.category === cell.category);
      if (!board || !cell.date) continue;
      const i = board.dates.indexOf(cell.date);
      const slot = board.slots.find((s) => isDutyCell(cell, cell.category, cell.date!, s));
      if (i >= 0 && slot) slot.assignees[i] = cell.after;
    }

    for (const n of action.notifications) {
      if (!next.notifications.some((m) => m.id === n.id)) next.notifications.push(n);
    }
  }

  return next;
}
