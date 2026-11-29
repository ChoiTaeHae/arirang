"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { DemoSession, Member } from "@/lib/types";

/**
 * 시연용 로그인 (CLAUDE.md 3장: 실제 인증 없음).
 * 계정 선택 화면에서 고른 부원을 localStorage 에 보관하고, 동아리 메인이 그 계정으로 화면을 그린다.
 */

const STORAGE_KEY = "arirang:demo-session";
/** 같은 탭 안에서 저장했을 때도 구독 중인 화면이 다시 그리도록 */
const CHANGE_EVENT = "arirang:demo-session-change";

export function sessionFromMember(member: Member): DemoSession {
  return { memberId: member.id, name: member.name, permission: member.permission };
}

export function saveDemoSession(session: DemoSession) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearDemoSession() {
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange); // 다른 탭에서 바꿨을 때
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** 문자열 그대로 비교해야 useSyncExternalStore 가 매번 새 값으로 보지 않는다 */
function readRaw(): string | null {
  return window.localStorage.getItem(STORAGE_KEY);
}

function parse(raw: string | null): DemoSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DemoSession>;
    if (typeof value.memberId !== "string" || typeof value.name !== "string") return null;
    return value as DemoSession;
  } catch {
    return null;
  }
}

/**
 * 지금 로그인한 시연 계정.
 * - `ready` 가 false 인 동안(서버 렌더·hydration 직후)은 아직 localStorage 를 읽지 않은 상태
 */
export function useDemoSession() {
  // 서버에서는 undefined → 클라이언트에서 읽으면 string | null
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readRaw, () => undefined);
  const session = useMemo(() => (raw === undefined ? null : parse(raw)), [raw]);
  return { session, ready: raw !== undefined, save: saveDemoSession, clear: clearDemoSession };
}
