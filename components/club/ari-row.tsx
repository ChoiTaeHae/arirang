import Image from "next/image";
import type { ReactNode } from "react";

/**
 * 아리 메시지 한 줄 = 왼쪽 프로필(28px) + 본문 (DESIGN.md 5장 캐릭터 '아리').
 * 연속된 아리 메시지는 첫 메시지에만 프로필을 두고, 나머지는 같은 폭을 비워 본문 줄을 맞춘다.
 * 이미지에 둥근 사각형이 이미 있어 테두리·그림자·배경을 덧대지 않는다.
 * 화면 읽기 프로그램은 본문의 sr-only "아리: " 로 읽으므로 이미지는 장식(alt="").
 */
export function AriRow({ showAvatar, children }: { showAvatar: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {showAvatar ? (
        <Image src="/mascot/ari-96.png" alt="" aria-hidden width={28} height={28} className="size-7 shrink-0" />
      ) : (
        <div aria-hidden className="w-7 shrink-0" />
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
