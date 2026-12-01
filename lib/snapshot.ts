import type { ClubSnapshot } from "@/lib/types";
import { mockSnapshot } from "@/lib/mock/snapshot";
import { withMockSwaps } from "@/lib/mock/swaps";
import { withMockSheets } from "@/lib/mock/sheets";

/** NEXT_PUBLIC_USE_MOCK=1 이면 구글 시트 대신 가짜 데이터·가짜 대화 (시연 예비) */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "1";

/**
 * 화면이 쓰는 동아리 스냅샷을 가져온다. 화면의 데이터 출처는 이 함수 하나뿐.
 *
 * - 기본: GET /api/sheets (진짜 구글 시트)
 * - NEXT_PUBLIC_USE_MOCK=1: lib/mock/snapshot.ts + 가짜 모드에서 만든 시트(lib/mock/sheets.ts)
 *   + 교환 요청·수락 결과(lib/mock/swaps.ts). 만든 시트에서도 교환할 수 있게 시트를 먼저 붙인다
 */
export async function getClubSnapshot(
  clubId: string,
  signal?: AbortSignal,
): Promise<ClubSnapshot> {
  if (USE_MOCK) {
    signal?.throwIfAborted();
    const base = { ...structuredClone(mockSnapshot), fetchedAt: new Date().toISOString() };
    return withMockSwaps(withMockSheets(base));
  }

  const res = await fetch(`/api/sheets?clubId=${encodeURIComponent(clubId)}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `시트를 불러오지 못했어요 (${res.status})`);
  }
  return (await res.json()) as ClubSnapshot;
}
