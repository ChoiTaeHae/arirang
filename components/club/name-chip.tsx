import { cn } from "@/lib/utils";

/** DESIGN.md 6장 NameChip — 사람 표시. 아바타는 만들지 않는다 */
export function NameChip({
  name,
  variant = "default",
}: {
  name: string;
  /** out = 빠지는 사람, in = 새로 들어오는 사람 */
  variant?: "default" | "out" | "in";
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[30px] items-center rounded-full px-3 text-sm font-[650] whitespace-nowrap text-ink ring-1 ring-line-strong ring-inset",
        variant === "out" && "text-ink-muted line-through ring-line",
        variant === "in" && "text-jade-800 ring-[1.5px] ring-jade-600",
      )}
    >
      {name}
    </span>
  );
}
