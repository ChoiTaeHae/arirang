/**
 * 가짜 모드(NEXT_PUBLIC_USE_MOCK=1)의 교환 요청 — /api/chat/confirm(교환 요청)·/api/swaps/[id] 대신 (시연 예비)
 *
 * 강바다가 요청 → 계정을 바꿔 권한결이 수락하는 흐름이 끝까지 되도록, 만든 요청과 그 결과(알림·바뀐 칸)를
 * sessionStorage 에 둔다. 계정을 바꾸면 화면이 새로 열리므로 화면 상태만으로는 이어지지 않기 때문.
 * 탭을 닫으면 처음 상태(seed)로 돌아간다 → 시연을 다시 할 수 있음.
 *
 * 검사·알림 문구·맞바꿀 칸은 서버와 같은 규칙 함수(lib/agent/tools/swap.ts)를 그대로 쓴다.
 */
import type { AgentAction, ClubSnapshot, DateString, DemoSession, SwapRequest } from "@/lib/types";
import {
  checkSwap,
  createSwapRequest,
  expiredRequests,
  planSwapAccept,
  rejectNotifications,
} from "@/lib/agent/tools/swap";
import { applyActions } from "@/lib/changed-cells";

const STORAGE_KEY = "arirang:mock-swaps";

interface MockSwapState {
  swaps: SwapRequest[];
  /** 요청·수락·거절로 생긴 알림과 바뀐 칸 (시트에 쓴 것처럼 스냅샷에 겹침) */
  actions: AgentAction[];
}

function load(): MockSwapState {
  if (typeof window === "undefined") return { swaps: [], actions: [] };
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<MockSwapState>) : null;
    return { swaps: value?.swaps ?? [], actions: value?.actions ?? [] };
  } catch {
    return { swaps: [], actions: [] };
  }
}

function save(state: MockSwapState) {
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/** 만료 처리한 요청 목록 (서버 syncSwaps 처럼 읽을 때 판정. 가짜 모드는 만료 알림은 보내지 않음) */
function currentSwaps(state: MockSwapState, now: Date): SwapRequest[] {
  const expired = new Set(expiredRequests(state.swaps, now).map((r) => r.id));
  return state.swaps.map((r) =>
    expired.has(r.id) ? { ...r, status: "만료", decidedAt: now.toISOString() } : r,
  );
}

/** 가짜 스냅샷 + 지금까지 한 교환 요청·수락 결과 (lib/snapshot.ts 의 getClubSnapshot 이 씀) */
export function withMockSwaps(snapshot: ClubSnapshot): ClubSnapshot {
  const state = load();
  if (state.swaps.length === 0 && state.actions.length === 0) return snapshot;
  return { ...applyActions(snapshot, state.actions), swaps: currentSwaps(state, new Date()) };
}

/** "교환 요청 보내기" (= /api/chat/confirm 의 교환 요청). 검사에 걸리면 ok:false, 아무것도 안 남김 */
export function mockCreateSwap(
  snapshot: ClubSnapshot,
  actor: DemoSession,
  input: { category: string; fromDate: DateString; toDate: DateString },
): { action: AgentAction; request: SwapRequest | null } {
  const now = new Date();
  const state = load();
  const pending = currentSwaps(state, now).filter((r) => r.status === "대기");
  const check = checkSwap(snapshot, actor, input, pending);
  if (!check.ok) {
    return {
      action: { type: "swap", ok: false, summary: "교환 요청", reason: check.reason, changedCells: [], notifications: [] },
      request: null,
    };
  }
  const { request, notifications } = createSwapRequest(snapshot, check, input, now);
  const action: AgentAction = {
    type: "swap",
    ok: true,
    summary: `${input.category} 교환 요청`,
    changedCells: [], // 칸은 상대가 수락할 때 바뀜
    notifications,
  };
  save({ swaps: [...state.swaps, request], actions: [...state.actions, action] });
  return { action, request };
}

/** 받은 사람의 수락·거절 (= POST /api/swaps/[id]). 응답 모양도 같다 */
export function mockRespondSwap(
  snapshot: ClubSnapshot,
  id: string,
  answer: "accept" | "reject",
  actor: DemoSession,
): { action: AgentAction; reply: string; request: SwapRequest } {
  const now = new Date();
  const state = load();
  const request = currentSwaps(state, now).find((r) => r.id === id);
  if (!request) throw new Error("교환 요청을 찾지 못했어요.");

  const refuse = (reason: string) => ({
    action: { type: "swap" as const, ok: false, summary: "교환 요청", reason, changedCells: [], notifications: [] },
    reply: reason,
    request,
  });
  if (actor.name !== request.to) return refuse("교환 요청은 받은 사람만 답할 수 있어요.");
  if (request.status !== "대기") return refuse(`이미 ${request.status}된 요청이에요.`);

  let action: AgentAction;
  let reply: string;
  let next: SwapRequest;
  if (answer === "reject") {
    action = {
      type: "swap",
      ok: true,
      summary: `${request.sheet} 교환 거절`,
      changedCells: [],
      notifications: rejectNotifications(snapshot, request, now),
    };
    next = { ...request, status: "거절", decidedAt: now.toISOString() };
    reply = `거절했어요. ${request.from}에게 알렸어요.`;
  } else {
    action = planSwapAccept(snapshot, actor, request, now);
    if (!action.ok) return refuse(action.reason ?? "교환하지 못했어요.");
    next = { ...request, status: "완료", decidedAt: now.toISOString() };
    reply = `바꿨어요: **${action.summary}**.`;
  }

  save({
    swaps: state.swaps.map((r) => (r.id === id ? next : r)),
    actions: [...state.actions, action],
  });
  return { action, reply, request: next };
}
