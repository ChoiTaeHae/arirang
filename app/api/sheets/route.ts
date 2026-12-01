/**
 * GET /api/sheets?clubId=bitsori → ClubSnapshot
 *
 * 화면이 5초마다 부르지만 구글 읽기 한도 때문에 결과를 9초 동안 메모리에 캐시한다 (lib/sheets/snapshot-cache.ts).
 * 같은 순간에 들어온 요청은 진행 중인 읽기 하나를 같이 기다린다.
 * 시트를 쓰는 라우트는 끝에서 캐시를 비우므로, 쓴 직후 다시 읽으면 바뀐 내용이 온다.
 */
import type { NextRequest } from "next/server";
import { loadSnapshot } from "@/lib/sheets/snapshot-cache";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) {
    return Response.json({ error: "clubId가 필요해요." }, { status: 400, headers: NO_STORE });
  }

  try {
    return Response.json(await loadSnapshot(), { headers: NO_STORE });
  } catch (error) {
    console.error("[GET /api/sheets]", error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json(
      { error: `구글 시트를 읽지 못했어요. (${detail})` },
      { status: 500, headers: NO_STORE },
    );
  }
}
