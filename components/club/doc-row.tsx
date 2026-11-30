import { ExternalLink } from "lucide-react";
import type { ClubDoc } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * 문서 한 줄 (DESIGN.md 6장 DocRow): 제목 · 분류 + 오른쪽 "열기".
 * 줄 전체가 새 탭 링크. 링크가 비면 "아직 링크가 없어요"로 보이고 누를 수 없다.
 * `showKind` = 분류를 줄에 보일지 (문서함 화면은 분류별 묶음이라 끔)
 */
export function DocRow({ doc, showKind = true }: { doc: ClubDoc; showKind?: boolean }) {
  const sub = showKind ? doc.kind : doc.description;
  const body = (
    <>
      <span className="min-w-0">
        <span className="block text-[15px] leading-[23px] font-[650] text-ink">{doc.title}</span>
        {sub && <span className="block text-[13px] leading-[18px] text-ink-muted">{sub}</span>}
      </span>
      {doc.url ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-[650] whitespace-nowrap text-ink-secondary">
          열기
          <ExternalLink className="size-4" aria-hidden />
        </span>
      ) : (
        <span className="shrink-0 text-[13px] leading-[18px] whitespace-nowrap text-ink-muted">
          아직 링크가 없어요
        </span>
      )}
    </>
  );
  const row = "flex items-center justify-between gap-4 px-1 py-3";

  return (
    <li>
      {doc.url ? (
        <a
          href={doc.url}
          target="_blank"
          rel="noopener noreferrer"
          title={doc.url}
          className={cn(row, "rounded-md hover:bg-hover")}
        >
          {body}
          <span className="sr-only">(새 탭에서 열림)</span>
        </a>
      ) : (
        <div className={row}>{body}</div>
      )}
    </li>
  );
}

/** 가로선으로 나눈 문서 목록. 색 바탕·카드 없음 */
export function DocList({ docs, showKind = true }: { docs: ClubDoc[]; showKind?: boolean }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {docs.map((doc) => (
        <DocRow key={`${doc.title}-${doc.url}`} doc={doc} showKind={showKind} />
      ))}
    </ul>
  );
}
