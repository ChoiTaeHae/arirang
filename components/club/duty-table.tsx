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

export interface DutyTableCell {
  value: string | null;
  /** 에이전트가 방금 바꾼 칸 (3초 강조는 부모가 켜고 끔) */
  changed?: boolean;
  /** 아래로 합칠 칸 수 (타임테이블에서 같은 사람이 연속된 칸) */
  rowSpan?: number;
  /** 위 칸의 rowSpan 에 덮인 칸 — 그리지 않음 */
  covered?: boolean;
  /** 블록 안 이름 아래 보조 줄 (예: "12:00–13:00") */
  detail?: string;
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
                  <BlockCell key={columns[i]?.key ?? i} cell={cell} name={cell.value} />
                ) : (
                  <td
                    key={columns[i]?.key ?? i}
                    rowSpan={cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                    className={cn(
                      cellPad,
                      "text-[15px] leading-[23px] whitespace-nowrap transition-colors duration-500",
                      cell.rowSpan && cell.rowSpan > 1 && "align-top",
                      cell.value ? "font-[650] text-ink" : "font-[450] text-ink-muted",
                      cell.changed && "bg-jade-50 font-bold text-jade-800",
                    )}
                  >
                    {cell.value ?? emptyLabel}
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
function BlockCell({ cell, name }: { cell: DutyTableCell; name: string }) {
  const span = cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined;

  return (
    <td rowSpan={span} className="relative p-0.5 align-top">
      <div
        className={cn(
          "absolute inset-0.5 overflow-hidden rounded-md px-2 py-1.5 transition-colors duration-500",
          cell.changed ? "bg-jade-50 text-jade-800" : "bg-surface-muted text-ink",
        )}
      >
        <span
          className={cn(
            "block truncate text-sm leading-5 whitespace-nowrap",
            cell.changed ? "font-bold" : "font-[650]",
          )}
        >
          {name}
        </span>
        {cell.detail && (
          <span
            className={cn(
              "block truncate text-[13px] leading-[18px] whitespace-nowrap",
              cell.changed ? "text-jade-800" : "text-ink-secondary",
            )}
          >
            {cell.detail}
          </span>
        )}
      </div>
    </td>
  );
}
