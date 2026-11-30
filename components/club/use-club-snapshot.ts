"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClubSnapshot } from "@/lib/types";
import { getClubSnapshot } from "@/lib/snapshot";

/** CLAUDE.md 3장: 화면은 5초 간격 polling */
const POLL_MS = 5000;

/**
 * 동아리 스냅샷 polling. `refresh()`는 다음 polling 을 기다리지 않고 바로 한 번 다시 읽는다
 * (아리랑이 시트를 바꾼 직후). 읽는 중이던 요청은 취소하고 새로 읽으므로 옛 값이 뒤늦게 덮어쓰지 않는다.
 */
export function useClubSnapshot(clubId: string) {
  const [snapshot, setSnapshot] = useState<ClubSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let controller = new AbortController();

    async function load() {
      controller.abort();
      const mine = new AbortController();
      controller = mine;
      try {
        const next = await getClubSnapshot(clubId, mine.signal);
        if (mine.signal.aborted) return;
        setSnapshot(next);
        setError(null);
      } catch (e) {
        if (mine.signal.aborted) return;
        setError(e instanceof Error ? e.message : "시트를 불러오지 못했어요");
      }
    }

    loadRef.current = load;
    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      clearInterval(id);
      controller.abort();
      loadRef.current = async () => {};
    };
  }, [clubId]);

  const refresh = useCallback(() => loadRef.current(), []);

  return { snapshot, error, refresh };
}
