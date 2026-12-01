import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ClubScreen } from "@/components/club/club-screen";
import { mockSnapshot } from "@/lib/mock/snapshot";
import { USE_MOCK } from "@/lib/snapshot";
import { loadSnapshot } from "@/lib/sheets/snapshot-cache";

/**
 * 브라우저 탭 제목 "아리랑 · {동아리 이름}" (DESIGN.md 5장).
 * 화면 코드(document.title)로만 바꾸면 Next 가 메타데이터(레이아웃의 "아리랑")를 나중에 다시 적용해 되돌아가므로,
 * 이 페이지의 메타데이터로 정한다. 동아리 이름은 /api/sheets 와 같은 캐시에서 읽음 (읽기 실패면 "아리랑").
 *
 * cacheComponents 가 켜져 있어 Next 가 페이지를 미리 그리는데(prerender), 시트 읽기·Date.now() 는 요청 때 해야 한다.
 * → connection() 으로 요청 때까지 미루고, 페이지에 RequestTimeMarker 를 둬서 "일부러 요청 때 그리는 내용이 있음"을 알린다
 *   (generate-metadata.md 「With Cache Components」). 화면 틀은 그대로 미리 그려지고 제목만 뒤이어 들어온다.
 */
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  try {
    const clubName = USE_MOCK ? mockSnapshot.settings.clubName : (await loadSnapshot()).settings.clubName;
    return { title: clubName ? `아리랑 · ${clubName}` : "아리랑" };
  } catch {
    return { title: "아리랑" };
  }
}

/**
 * 동아리 메인: 사이드바 + 상단 바 + 채팅(왼쪽) + 시트 패널(오른쪽)
 * 데이터는 components/club/use-club-snapshot.ts → lib/snapshot.ts 의 getClubSnapshot 한 곳에서 가져온다.
 */
export default function ClubPage({ params }: PageProps<"/club/[clubId]">) {
  return (
    <>
      <Suspense fallback={null}>
        <ClubScreen params={params} />
      </Suspense>
      <RequestTimeMarker />
    </>
  );
}

/** 아무것도 그리지 않음. 요청 때 정하는 메타데이터(제목)가 있다는 표시 */
async function WaitForRequest() {
  await connection();
  return null;
}

function RequestTimeMarker() {
  return (
    <Suspense>
      <WaitForRequest />
    </Suspense>
  );
}
