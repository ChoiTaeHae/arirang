import { cn } from "@/lib/utils";

/**
 * DESIGN.md 6장 Button — 확인 카드·알림함이 같이 쓰는 버튼 모양
 * - 보조 동작(취소, 거절) = 테두리·배경 없는 텍스트 버튼, hover 때만 bg-hover
 * - 에이전트 실행 = 비취 + shadow-press. 처리 중은 jade-400, 누를 수 없으면 배경 없이 muted
 */
export const TEXT_BUTTON =
  "h-[38px] rounded-md px-3 text-sm font-[650] whitespace-nowrap text-ink-secondary hover:bg-hover disabled:pointer-events-none disabled:text-ink-muted";

export function runButtonClass(state: "ready" | "busy" | "off"): string {
  return cn(
    "h-[38px] rounded-md px-4 text-sm font-[650] whitespace-nowrap",
    state === "busy"
      ? "pointer-events-none bg-jade-400 text-on-primary shadow-press"
      : state === "ready"
        ? "bg-jade-600 text-on-primary shadow-press hover:bg-jade-800"
        : "pointer-events-none text-ink-muted",
  );
}
