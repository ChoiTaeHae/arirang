/**
 * 문서함 검색 (규칙 기반) — searchDocs (기능 ⑥, T5)
 *
 * 시스템 시트 `문서함` 탭(스냅샷 docs)에서 제목·설명·분류로 찾는다.
 * LLM은 사용자의 말에서 찾을 말(예: "입회원서")만 뽑아 넘기고, 고르는 것과 링크는 코드가 정한다
 * → 없는 링크를 지어내지 않음.
 */
import type { ClubDoc, ClubSnapshot, DocKind } from "@/lib/types";

export type SearchDocsResult =
  | { ok: true; docs: ClubDoc[] }
  | { ok: false; reason: string; suggestions: string[] };

/** 찾을 말에서 뺄 군더더기 (조사·질문 말투) */
const NOISE = /(어딨어요|어딨어|어디있어요|어디있어|어디에|어디|있나요|있어요|있어|알려줘|알려|보내줘|링크|주소|좀|\?)/g;

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "");
}

function terms(query: string): string[] {
  return query
    .replace(NOISE, " ")
    .split(/[\s,·/]+/)
    .map((t) => t.replace(/(줘|요)$/, "").replace(/(은|는|을|를|도)$/, ""))
    .map(norm)
    .filter((t) => t.length >= 1);
}

function score(doc: ClubDoc, ts: string[], whole: string): number {
  const title = norm(doc.title);
  const desc = norm(doc.description);
  let s = 0;
  if (whole && title === whole) s += 100;
  else if (whole && (title.includes(whole) || whole.includes(title))) s += 60;
  for (const t of ts) {
    if (title.includes(t)) s += 20;
    else if (desc.includes(t)) s += 8;
    if (norm(doc.kind) === t) s += 5;
  }
  return s;
}

export function searchDocs(snapshot: ClubSnapshot, query: string, kind?: DocKind): SearchDocsResult {
  const pool = snapshot.docs.filter((d) => !kind || d.kind === kind);
  const all = pool.map((d) => d.title);
  if (pool.length === 0) {
    return { ok: false, reason: "문서함에 등록된 문서가 없어요.", suggestions: [] };
  }

  const ts = terms(query);
  const whole = ts.join("");
  const hits = pool
    .map((doc) => ({ doc, s: score(doc, ts, whole) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.doc);

  if (hits.length === 0) {
    return { ok: false, reason: `문서함에서 '${query}'에 맞는 문서를 찾지 못했어요.`, suggestions: all };
  }
  // 제목이 딱 맞는 문서가 있으면 그것만, 아니면 최대 5개
  const best = hits.filter((d) => norm(d.title) === whole);
  return { ok: true, docs: best.length ? best : hits.slice(0, 5) };
}
