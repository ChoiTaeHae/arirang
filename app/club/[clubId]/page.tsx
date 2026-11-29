import { Suspense } from "react";
import { ClubScreen } from "@/components/club/club-screen";

/**
 * 동아리 메인: 사이드바 + 상단 바 + 채팅(왼쪽) + 시트 패널(오른쪽)
 * 데이터는 components/club/use-club-snapshot.ts → lib/snapshot.ts 의 getClubSnapshot 한 곳에서 가져온다.
 */
export default function ClubPage({ params }: PageProps<"/club/[clubId]">) {
  return (
    <Suspense fallback={null}>
      <ClubScreen params={params} />
    </Suspense>
  );
}
