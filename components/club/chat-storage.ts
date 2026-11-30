"use client";

import { useEffect } from "react";

/**
 * 계정별 채팅 대화 보관 (sessionStorage) — 계정을 바꿨다가 돌아오면 그 계정 대화(확인 카드·상태 포함)가 그대로.
 * 탭을 닫으면 사라진다. 진짜 대화(use-live-agent-chat)와 가짜 대화(use-mock-agent-chat)가 키를 따로 쓴다.
 *
 * ChatPanel 은 계정마다 key={memberId} 로 새로 그려지므로(club-screen), 처음 렌더에서 한 번만 읽으면 된다.
 * 화면은 계정을 읽은 뒤(클라이언트)에만 채팅을 그리므로 서버 렌더와 어긋나지 않는다.
 */
export function chatStorageKey(kind: "live" | "mock", memberId: string): string {
  return `arirang:chat:${kind}:${memberId}`;
}

export function loadChat<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** value 가 바뀔 때마다 저장. 저장 공간이 모자라면 조용히 건너뜀 (대화는 화면에 그대로 있음) */
export function useSaveChat(key: string, value: unknown) {
  useEffect(() => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 무시
    }
  }, [key, value]);
}
