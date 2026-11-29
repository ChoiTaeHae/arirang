/**
 * GET /api/sheets?clubId=bitsori → ClubSnapshot
 *
 * 화면이 5초마다 부르므로 결과를 3초 동안 메모리에 캐시한다.
 * 여러 화면이 동시에 불러도 구글 API는 3초에 한 번(파일 4개 = 요청 4회)만 호출된다.
 * 같은 순간에 들어온 요청은 진행 중인 읽기 하나를 같이 기다린다.
 */
import type { NextRequest } from "next/server";
import type { ClubSnapshot } from "@/lib/types";
import { readClubSnapshot } from "@/lib/sheets/read";

const CACHE_MS = 3000;

const cache = new Map<string, { at: number; promise: Promise<ClubSnapshot> }>();

function loadSnapshot(clubId: string): Promise<ClubSnapshot> {
  const hit = cache.get(clubId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;

  // 지금은 동아리가 하나뿐 (SPREADSHEET_ID). clubId 는 캐시 키로만 쓴다.
  const promise = readClubSnapshot();
  cache.set(clubId, { at: Date.now(), promise });
  // 실패한 결과는 캐시에 남기지 않음 → 다음 요청이 바로 다시 시도
  promise.catch(() => {
    if (cache.get(clubId)?.promise === promise) cache.delete(clubId);
  });
  return promise;
}

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) {
    return Response.json({ error: "clubId가 필요해요." }, { status: 400, headers: NO_STORE });
  }

  try {
    return Response.json(await loadSnapshot(clubId), { headers: NO_STORE });
  } catch (error) {
    console.error("[GET /api/sheets]", error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json(
      { error: `구글 시트를 읽지 못했어요. (${detail})` },
      { status: 500, headers: NO_STORE },
    );
  }
}
