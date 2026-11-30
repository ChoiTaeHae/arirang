import { cn } from "@/lib/utils";

/**
 * DutyTable — 배치표(역할 × 날짜)와 동방 타임테이블(시간 × 요일)을 같은 규칙으로 그린다.
 * DESIGN.md 6장 「DutyTable」 기준. 시트 구조는 모르고, 행·열·칸만 받는다.
 */

export interface DutyTableColumn {
  key: string;
  label: string;
  /** 이번 주(배치표) / 오늘(타임테이블) — 머리글만 굵게 */
  current?: boolean;
}

/**
 * 에이전트가 방금 바꾼 칸의 단계 (시간 진행은 부모가 관리)
 * - swap: 이전 이름 취소선 → 0.4초 뒤 이전 이름은 위로 사라지고 새 이름이 아래에서 올라옴 (약 0.75초)
 * - on:   bg-jade-50 + 안쪽 비취 테두리로 3초 강조. 이 단계가 끝나면 0.6초에 걸쳐 원래대로
 */
export type CellChangePhase = "swap" | "on";

export interface DutyTableCellChange {
  phase: CellChangePhase;
  /** 바뀌기 전 값 (null = 빈칸) */
  before: string | null;
}

export interface DutyTableCell {
  value: string | null;
  /** 에이전트가 방금 바꾼 칸 */
  change?: DutyTableCellChange;
  /** 아래로 합칠 칸 수 (타임테이블에서 같은 사람이 연속된 칸) */
  rowSpan?: number;
  /** 위 칸의 rowSpan 에 덮인 칸 — 그리지 않음 */
  covered?: boolean;
  /** 블록 안 이름 아래 보조 줄 (예: "12:00–13:00") */
  detail?: string;
  /** 부원 이름이 아닌 값(행사명, 예: 기도회) — 블록은 같은 회색, 글자만 font-normal text-ink-secondary */
  event?: boolean;
}

export interface DutyTableRow {
  key: string;
  label: string;
  cells: DutyTableCell[]; // columns 와 같은 순서
}

interface DutyTableProps {
  caption: string;
  cornerLabel: string; // 왼쪽 위 머리글: "역할" / "시간"
  columns: DutyTableColumn[];
  rows: DutyTableRow[];
  /** 빈칸 문구. 배치표 "미배치", 타임테이블은 비움 */
  emptyLabel?: string;
  /** 행 높이를 낮춤 (약 36px) — 동방 타임테이블 */
  dense?: boolean;
  /** 값 있는 칸을 예약 블록으로 그림 (합친 칸 높이를 다 채움) — 동방 타임테이블 */
  blocks?: boolean;
  /** table-fixed: 첫 열 72px 고정, 나머지 열은 같은 너비 — 동방 타임테이블 */
  fixedLayout?: boolean;
}

export function DutyTable({
  caption,
  cornerLabel,
  columns,
  rows,
  emptyLabel = "미배치",
  dense = false,
  blocks = false,
  fixedLayout = false,
}: DutyTableProps) {
  const cellPad = dense ? "px-4 py-1.5" : "px-4 py-2.5";

  return (
    <div className="overflow-x-auto rounded-lg bg-canvas shadow-card">
      <table
        className={cn(
          "w-full min-w-[520px] border-collapse text-left",
          fixedLayout && "table-fixed",
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-surface-muted text-[13px] leading-[18px] font-[650] text-ink-secondary">
            <th
              scope="col"
              className={cn(
                "px-4 py-2.5 whitespace-nowrap",
                fixedLayout ? "w-[72px]" : "w-[120px]",
              )}
            >
              {cornerLabel}
            </th>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn("px-4 py-2.5 whitespace-nowrap", col.current && "font-bold text-ink")}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={cn("border-t border-line", dense && "h-9")}>
              <th
                scope="row"
                className={cn(
                  cellPad,
                  "text-sm font-normal whitespace-nowrap text-ink-secondary",
                )}
              >
                {row.label}
              </th>
              {row.cells.map((cell, i) =>
                cell.covered ? null : blocks && cell.value ? (
                  <BlockCell
                    key={columns[i]?.key ?? i}
                    cell={cell}
                    name={cell.value}
                    emptyLabel={emptyLabel}
                  />
                ) : (
                  <td
                    key={columns[i]?.key ?? i}
                    data-changed={cell.change ? "" : undefined}
                    rowSpan={cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                    className={cn(
                      cellPad,
                      "text-[15px] leading-[23px] whitespace-nowrap",
                      CHANGE_RING,
                      cell.rowSpan && cell.rowSpan > 1 && "align-top",
                      cell.value ? "font-[650] text-ink" : "font-[450] text-ink-muted",
                      cell.change?.phase === "on" ? CHANGE_ON : CHANGE_OFF,
                    )}
                  >
                    <CellText
                      text={cell.value ?? emptyLabel}
                      change={cell.change}
                      emptyLabel={emptyLabel}
                    />
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 예약 한 건 = 블록 하나. 칸 가장자리에서 2px 안쪽을 absolute 로 채워서
 * rowSpan 으로 합친 칸의 너비·높이를 다 덮는다. 색 바탕·테두리 없이 bg-surface-muted 만.
 * 열 너비는 table-fixed(fixedLayout)가 정하므로 블록은 칸에 맞춰 넘치는 글자를 자른다.
 */
function BlockCell({
  cell,
  name,
  emptyLabel,
}: {
  cell: DutyTableCell;
  name: string;
  emptyLabel: string;
}) {
  const span = cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined;
  const on = cell.change?.phase === "on";

  return (
    <td
      rowSpan={span}
      data-changed={cell.change ? "" : undefined}
      className="relative p-0.5 align-top"
    >
      <div
        className={cn(
          "absolute inset-0.5 overflow-hidden rounded-md px-2 py-1.5",
          CHANGE_RING,
          on
            ? CHANGE_ON
            : cn(
                "bg-surface-muted",
                cell.event ? "font-normal text-ink-secondary" : "font-[650] text-ink",
                CHANGE_OFF,
              ),
        )}
      >
        <span className="block truncate text-sm leading-5 whitespace-nowrap">
          <CellText text={name} change={cell.change} emptyLabel={emptyLabel} />
        </span>
        {cell.detail && (
          <span
            className={cn(
              "block truncate text-[13px] leading-[18px] font-[450] whitespace-nowrap",
              on ? "text-jade-800" : "text-ink-secondary",
            )}
          >
            {cell.detail}
          </span>
        )}
      </div>
    </td>
  );
}

/* ------------------------------------------------- 바뀐 칸 표현 (DESIGN.md 6장) */

/** 모든 칸에 투명한 안쪽 테두리를 깔아 두고 색만 바꿔서, 강조가 꺼질 때도 테두리가 0.6초에 걸쳐 사라지게 한다 */
export const CHANGE_RING = "ring-[1.5px] ring-inset ring-transparent";
/** 강조 중 — 켜질 때는 바로 (transition 없음). NameChip "들어옴"과 같은 비취 테두리 */
export const CHANGE_ON = "bg-jade-50 font-bold text-jade-800 ring-jade-600 transition-none";
/** 평소 — 강조가 꺼질 때 0.6초에 걸쳐 원래대로 */
export const CHANGE_OFF =
  "transition-[background-color,color,box-shadow] duration-600 ease-out";

/**
 * 칸 안의 글자. swap 단계에서는 이전 값과 새 값을 같은 자리에 겹쳐 놓고 위아래로 바꾼다.
 * inline-grid + overflow-hidden 이라 칸 높이는 한 줄 그대로이고, 너비는 둘 중 긴 쪽에 맞춰 흔들리지 않는다.
 * prefers-reduced-motion 이면 이전 값은 숨기고 새 값만 움직임 없이 보여 준다.
 */
export function CellText({
  text,
  change,
  emptyLabel,
}: {
  text: string;
  change?: DutyTableCellChange;
  emptyLabel: string;
}) {
  if (change?.phase !== "swap") return <>{text}</>;

  return (
    <span className="inline-grid overflow-hidden align-top">
      <span
        aria-hidden
        className="font-[650] text-ink-muted line-through [grid-area:1/1] animate-cell-out motion-reduce:hidden"
      >
        {change.before ?? emptyLabel}
      </span>
      <span className="[grid-area:1/1] animate-cell-in motion-reduce:animate-none">{text}</span>
    </span>
  );
}
