"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { ClubSnapshot, Member } from "@/lib/types";
import { getClubSnapshot } from "@/lib/snapshot";
import { sessionFromMember, useDemoSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 맨 위에 따로 보여 줄 임원 계정 (시연 진행자) */
const LEAD_MEMBER_ID = "m01";

/**
 * 시연용 로그인: 부원 탭의 한 명을 골라 그 사람 화면으로 들어간다.
 * 김가람(대표)이 맨 위, 나머지 부원은 이름 목록.
 */
export function AccountPicker({ clubId }: { clubId: string }) {
  const router = useRouter();
  const { session, save } = useDemoSession();
  const [snapshot, setSnapshot] = useState<ClubSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getClubSnapshot(clubId, controller.signal)
      .then(setSnapshot)
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "부원 목록을 불러오지 못했어요");
        }
      });
    return () => controller.abort();
  }, [clubId]);

  function choose(member: Member) {
    save(sessionFromMember(member));
    router.push(`/club/${clubId}`);
  }

  const lead = snapshot?.members.find((m) => m.id === LEAD_MEMBER_ID);
  const others = snapshot?.members.filter((m) => m.id !== LEAD_MEMBER_ID) ?? [];

  return (
    <main className="flex flex-1 justify-center px-8 py-16">
      <div className="w-full max-w-[560px]">
        {/* 서비스 로고 = 캐릭터 '아리' (DESIGN.md 5장). 테두리·그림자 덧대지 않기 */}
        <Image src="/mascot/ari.png" alt="아리" width={72} height={72} priority className="mb-4 size-[72px]" />
        <p className="text-[13px] leading-[18px] text-ink-muted">
          {snapshot ? snapshot.settings.clubName : "아리랑"}
        </p>
        <h1 className="mt-1 text-xl leading-7 font-[750] tracking-[-0.02em] text-ink">
          어떤 계정으로 들어갈까요?
        </h1>
        <p className="mt-1 text-[15px] leading-[23px] text-ink-secondary">
          시연용 계정이에요. 고른 사람에게 온 알림과 맡은 일이 보여요.
        </p>

        {!snapshot ? (
          <p className={cn("mt-8 text-[15px]", error ? "text-danger" : "text-ink-secondary")}>
            {error ?? "부원 목록을 불러오는 중이에요."}
          </p>
        ) : (
          <>
            {lead && (
              <section aria-label="임원" className="mt-8">
                <button
                  type="button"
                  onClick={() => choose(lead)}
                  className="flex w-full items-center justify-between gap-4 rounded-lg bg-canvas px-5 py-4 text-left shadow-card hover:bg-hover"
                >
                  <span>
                    <span className="block text-[15px] font-[650] whitespace-nowrap text-ink">
                      {lead.name}
                    </span>
                    <span className="block text-[13px] leading-[18px] text-ink-muted">
                      {describe(lead)}
                    </span>
                  </span>
                  {session?.memberId === lead.id && <CurrentLabel />}
                </button>
              </section>
            )}

            <section aria-labelledby="member-list-title" className="mt-8">
              <h2
                id="member-list-title"
                className="px-1 pb-2 text-[13px] leading-[18px] font-[650] text-ink-muted"
              >
                부원
              </h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-1 rounded-lg bg-canvas p-2 shadow-card">
                {others.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => choose(m)}
                      className="flex h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left hover:bg-hover"
                    >
                      <span className="text-[15px] font-[650] whitespace-nowrap text-ink">{m.name}</span>
                      {session?.memberId === m.id ? (
                        <CurrentLabel />
                      ) : (
                        m.position && (
                          <span className="text-[13px] leading-[18px] whitespace-nowrap text-ink-muted">
                            {m.position}
                          </span>
                        )
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function describe(member: Member) {
  return member.position ? `${member.permission} · ${member.position}` : member.permission;
}

function CurrentLabel() {
  return (
    <span className="text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink">지금 계정</span>
  );
}
