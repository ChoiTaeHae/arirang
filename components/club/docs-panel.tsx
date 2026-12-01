import { DOC_KINDS, type ClubDoc, type DocKind } from "@/lib/types";
import { DocList } from "./doc-row";

/**
 * 문서함 — DESIGN.md 6장 Category: 분류별 묶음 제목(13px 650 muted), 항목엔 태그 없음.
 * 묶음 순서는 DOC_KINDS 순서, 묶음 안은 시트에 적힌 순서 그대로.
 */
export function DocsPanel({ docs }: { docs: ClubDoc[] }) {
  const groups = DOC_KINDS.map((kind) => ({
    kind: kind as DocKind,
    items: docs.filter((d) => d.kind === kind),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <h2 className="text-[17px] leading-6 font-bold text-ink">문서함</h2>

      {groups.length === 0 ? (
        <p className="mt-4 text-[15px] leading-[23px] text-ink-secondary">
          문서함에 등록된 문서가 없어요.
        </p>
      ) : (
        <div className="mt-5 max-w-[720px] space-y-6">
          {groups.map(({ kind, items }) => (
            <section key={kind} aria-labelledby={`docs-${kind}`}>
              <h3
                id={`docs-${kind}`}
                className="pb-2 text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink-muted"
              >
                {kind}
              </h3>
              <DocList docs={items} showKind={false} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
