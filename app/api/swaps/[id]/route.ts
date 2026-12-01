/**
 * POST /api/swaps/[id] — 교환 요청 수락·거절 (tasks.md 3.5). **LLM을 거치지 않는다.**
 *
 * 요청: { action: "accept" | "reject", actor: DemoSession }
 *   - actor 는 요청을 받은 사람(상대) 본인이어야 함
 * 응답 200: { action: AgentAction, reply: string, request: SwapRequest }
 *   - accept 성공: action.changedCells = 맞바뀐 두 칸, notifications = 요청자 + 대표
 *   - reject: changedCells 없음, notifications = 요청자
 *   - action.ok=false 면 아무것도 안 바뀜 (reason: 이미 처리됨·만료·받은 사람 아님·그 사이 시트가 바뀜)
 * 응답 400/404/500: { error }
 */
import type { NextRequest } from "next/server";
import type { AgentAction, DemoSession, SwapRequest } from "@/lib/types";
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";
import { invalidateSnapshot } from "@/lib/sheets/snapshot-cache";
import { readClubSnapshot } from "@/lib/sheets/read";
import { appendNotifications } from "@/lib/sheets/write";
import { updateSwapRows } from "@/lib/sheets/swaps";
import { executeAction } from "@/lib/agent/tools";
import { planSwapAccept, rejectNotifications } from "@/lib/agent/tools/swap";
import { syncSwaps } from "@/lib/agent/swap-store";
import { appliedReply } from "@/lib/agent/proposals";

export const maxDuration = 30;

interface SwapBody {
  action?: "accept" | "reject";
  actor?: DemoSession;
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/swaps/[id]">) {
  const { id } = await ctx.params;
  let body: SwapBody;
  try {
    body = (await req.json()) as SwapBody;
  } catch {
    return Response.json({ error: "요청 형식이 잘못됐어요." }, { status: 400 });
  }
  const { action: kind, actor } = body;
  if ((kind !== "accept" && kind !== "reject") || !actor?.memberId) {
    return Response.json({ error: "action(accept|reject) 과 actor 가 필요해요." }, { status: 400 });
  }

  try {
    const sheets = getSheetsClient();
    const systemSpreadsheetId = getSystemSpreadsheetId();
    const now = new Date();
    const snapshot = await readClubSnapshot();
    if (!snapshot.members.some((m) => m.id === actor.memberId)) {
      return Response.json({ error: "부원 목록에 없는 계정이에요." }, { status: 403 });
    }

    const { table } = await syncSwaps(sheets, systemSpreadsheetId, snapshot, now);
    const row = table.rows.find((r) => r.request.id === id);
    if (!row) return Response.json({ error: "교환 요청을 찾지 못했어요." }, { status: 404 });
    const request = row.request;

    const refuse = (reason: string): Response => {
      const action: AgentAction = {
        type: "swap",
        ok: false,
        summary: "교환 요청",
        reason,
        changedCells: [],
        notifications: [],
      };
      return Response.json({ action, reply: reason, request });
    };
    if (actor.name !== request.to) return refuse("교환 요청은 받은 사람만 답할 수 있어요.");
    if (request.status !== "대기") return refuse(`이미 ${request.status}된 요청이에요.`);

    const decided = (status: SwapRequest["status"]): SwapRequest => ({
      ...request,
      status,
      decidedAt: now.toISOString(),
    });

    if (kind === "reject") {
      const notifications = rejectNotifications(snapshot, request, now);
      const next = decided("거절");
      await updateSwapRows(sheets, systemSpreadsheetId, table.header, [{ row: row.row, request: next }]);
      await appendNotifications(sheets, systemSpreadsheetId, notifications);
      const action: AgentAction = {
        type: "swap",
        ok: true,
        summary: `${request.sheet} 교환 거절`,
        changedCells: [],
        notifications,
      };
      return Response.json({ action, reply: `거절했어요. ${request.from}에게 알렸어요.`, request: next });
    }

    // 수락: 두 칸이 요청 때와 같은지 확인 → 맞바꿈 → 요청자·대표 알림 → 상태 '완료'
    const plan = planSwapAccept(snapshot, actor, request, now);
    if (!plan.ok) return refuse(plan.reason ?? "교환하지 못했어요.");
    const done = await executeAction(sheets, snapshot, plan, { systemSpreadsheetId });
    if (!done.ok) return Response.json({ action: done, reply: appliedReply(done), request });

    const next = decided("완료");
    await updateSwapRows(sheets, systemSpreadsheetId, table.header, [{ row: row.row, request: next }]);
    return Response.json({ action: done, reply: appliedReply(done), request: next });
  } catch (error) {
    console.error("[POST /api/swaps]", error);
    return Response.json({ error: "처리 중 문제가 생겼어요. 시트를 확인해 주세요." }, { status: 500 });
  } finally {
    // 시트를 썼을 수 있으니 /api/sheets 캐시를 비워, 화면이 바로 다시 읽을 때 바뀐 내용을 받게
    invalidateSnapshot();
  }
}
