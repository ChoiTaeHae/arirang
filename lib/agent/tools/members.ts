/**
 * 부원 찾기 (규칙 기반) — findMember
 *
 * "한별빛", "별빛", "별빛이" 처럼 성을 빼거나 조사가 붙어도 찾는다.
 * 여러 명이 걸리면 고르지 않고 후보를 그대로 돌려준다 (LLM이 되묻게).
 */
import type { ClubSnapshot, Member } from "@/lib/types";

export interface FindMemberResult {
  /** 딱 한 명으로 정해졌을 때만 */
  member: Member | null;
  /** 이름에 검색어가 들어간 부원들 (정해지지 않았을 때 되묻는 용도) */
  candidates: Member[];
}

const TRAILING_PARTICLES = /(님|씨|이가|이는|이도|이랑|이|가|은|는|도|랑|한테|에게)$/;

function normalize(text: string): string {
  return text.replace(/\s+/g, "").trim();
}

export function findMember(snapshot: ClubSnapshot, query: string): FindMemberResult {
  const q = normalize(query);
  if (!q) return { member: null, candidates: [] };

  const exact = snapshot.members.find((m) => m.name === q);
  if (exact) return { member: exact, candidates: [exact] };

  // 조사를 떼고 다시: "별빛이" → "별빛"
  const stripped = q.replace(TRAILING_PARTICLES, "") || q;
  for (const term of new Set([q, stripped])) {
    const hits = snapshot.members.filter((m) => m.name.includes(term) || m.id === term);
    if (hits.length === 1) return { member: hits[0], candidates: hits };
    if (hits.length > 1) return { member: null, candidates: hits };
  }
  return { member: null, candidates: [] };
}
