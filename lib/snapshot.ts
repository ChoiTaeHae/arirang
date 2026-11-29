import type { ClubSnapshot } from "@/lib/types";
import { mockSnapshot } from "@/lib/mock/snapshot";

/**
 * 화면이 쓰는 동아리 스냅샷을 가져온다. 화면의 데이터 출처는 이 함수 하나뿐.
 *
 * 지금은 가짜 데이터(lib/mock/snapshot.ts)를 돌려준다.
 * GET /api/sheets 가 생기면 아래 본문만 이렇게 바꾸면 된다.
 *
 *   const res = await fetch(`/api/sheets?clubId=${encodeURIComponent(clubId)}`, {
 *     cache: "no-store",
 *     signal,
 *   });
 *   if (!res.ok) throw new Error(`시트를 불러오지 못했어요 (${res.status})`);
 *   return (await res.json()) as ClubSnapshot;
 */
export async function getClubSnapshot(
  clubId: string,
  signal?: AbortSignal,
): Promise<ClubSnapshot> {
  void clubId; // 가짜 데이터는 동아리가 하나뿐
  signal?.throwIfAborted();
  return { ...structuredClone(mockSnapshot), fetchedAt: new Date().toISOString() };
}
