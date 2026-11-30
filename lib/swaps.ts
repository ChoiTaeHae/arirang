/**
 * 교환 요청 — 화면용 도우미 (클라이언트에서도 씀, tasks.md 3.5)
 *
 * - 스냅샷의 `swaps`는 시트에 적힌 상태 그대로다. 만료는 서버가 채팅·수락 때 시트에 적으므로,
 *   그 전에도 화면이 맞게 보이도록 swapStatusAt 으로 "지금 보면 만료"인지를 같은 규칙(24시간)으로 본다.
 * - 수락·거절은 respondSwap 하나로 보낸다: 기본은 POST /api/swaps/{id}, 가짜 모드는 lib/mock/swaps.ts.
 */
import type { AgentAction, ClubSnapshot, DemoSession, SwapRequest, SwapStatus } from "@/lib/types";
import { SWAP_EXPIRE_MS } from "@/lib/agent/tools/swap";
import { mockRespondSwap } from "@/lib/mock/swaps";
import { USE_MOCK } from "@/lib/snapshot";

/** `at` 시각에 보이는 상태: '대기'인데 생성 후 24시간이 지났으면 '만료' (lib/agent/tools/swap.ts expiredRequests 와 같은 규칙) */
export function swapStatusAt(request: SwapRequest, at: string): SwapStatus {
  if (request.status !== "대기") return request.status;
  const age = Date.parse(at) - Date.parse(request.createdAt);
  return age > SWAP_EXPIRE_MS ? "만료" : "대기";
}

export function findSwap(swaps: SwapRequest[], id: string | null | undefined): SwapRequest | null {
  if (!id) return null;
  return swaps.find((s) => s.id === id) ?? null;
}

export type SwapAnswer = "accept" | "reject";

/** POST /api/swaps/{id} 응답 */
export interface SwapResponse {
  action: AgentAction;
  reply: string;
  request: SwapRequest;
}

const TIMEOUT_MS = 35_000;

/**
 * 받은 사람이 교환 요청에 답한다. 서버가 거절하면(이미 처리됨 등) action.ok = false.
 * 요청 자체가 실패하면(400·404·500·시간 초과) Error — 메시지는 화면에 그대로 보여 줄 문장.
 */
export async function respondSwap(
  id: string,
  answer: SwapAnswer,
  actor: DemoSession,
  snapshot: ClubSnapshot,
): Promise<SwapResponse> {
  if (USE_MOCK) return mockRespondSwap(snapshot, id, answer, actor);

  let res: Response;
  try {
    res = await fetch(`/api/swaps/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: answer, actor }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("잠시 뒤 다시 시도해 주세요.");
  }
  const body = (await res.json().catch(() => null)) as (Partial<SwapResponse> & { error?: string }) | null;
  if (!res.ok || !body?.action || !body.request) {
    throw new Error(res.status < 500 && body?.error ? body.error : "잠시 뒤 다시 시도해 주세요.");
  }
  return { action: body.action, reply: body.reply ?? "", request: body.request };
}
