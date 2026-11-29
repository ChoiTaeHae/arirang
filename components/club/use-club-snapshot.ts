"use client";

import { useEffect, useState } from "react";
import type { ClubSnapshot } from "@/lib/types";
import { getClubSnapshot } from "@/lib/snapshot";

/** CLAUDE.md 3장: 화면은 5초 간격 polling */
const POLL_MS = 5000;

export function useClubSnapshot(clubId: string) {
  const [snapshot, setSnapshot] = useState<ClubSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let controller = new AbortController();

    async function load() {
      controller.abort();
      controller = new AbortController();
      try {
        const next = await getClubSnapshot(clubId, controller.signal);
        setSnapshot(next);
        setError(null);
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : "시트를 불러오지 못했어요");
      }
    }

    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      clearInterval(id);
      controller.abort();
    };
  }, [clubId]);

  return { snapshot, error };
}
