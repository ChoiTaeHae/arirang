/**
 * POST /api/chat/confirm — 확인 카드 실행 (tasks.md 3.2·3.3). **LLM을 거치지 않는다.**
 *
 * 요청: { proposalId: string, choice?: string, actor: DemoSession }
 *   - proposalId: 제안 도구 결과(ActionProposal)의 id
 *   - choice: 후보 목록 카드(candidates 있음)에서 고른 이름
 * 응답 200: { action: AgentAction, reply: string }
 *   - 시트 생성 카드: action.newSheet.url = 새 탭 주소 (화면이 답 아래 문서 줄로 보여 줌)
 *   - action.ok=false 면 실행하지 않음 (reason 에 사유: 권한 없음, 시트가 그 사이 바뀜, 후보 규칙 위반 …)
 *   - action.ok=true 면 시트 칸·알림함에 기록 완료. 화면은 changedCells 로 칸을 강조
 * 응답 400/500: { error }
 *
 * 매번 시트를 새로 읽어 규칙 기반 함수로 다시 계산한 뒤 쓴다 (화면이 보낸 카드 내용을 그대로 믿지 않음).
 */
import type { DemoSession } from "@/lib/types";
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";
import { invalidateSnapshot } from "@/lib/sheets/snapshot-cache";
import { readClubSnapshot } from "@/lib/sheets/read";
import { appendSwapRequest } from "@/lib/sheets/swaps";
import { createDateListSheet } from "@/lib/sheets/create";
import { executeAction, sendNotifications } from "@/lib/agent/tools";
import { appliedReply, decodeProposalId, resolveProposal } from "@/lib/agent/proposals";
import { syncSwaps } from "@/lib/agent/swap-store";

export const maxDuration = 30;

interface ConfirmBody {
  proposalId?: string;
  choice?: string;
  actor?: DemoSession;
}

export async function POST(req: Request) {
  let body: ConfirmBody;
  try {
    body = (await req.json()) as ConfirmBody;
  } catch {
    return Response.json({ error: "요청 형식이 잘못됐어요." }, { status: 400 });
  }
  const { proposalId, choice, actor } = body;
  if (!proposalId || !actor?.memberId) {
    return Response.json({ error: "proposalId 와 actor 가 필요해요." }, { status: 400 });
  }

  try {
    const snapshot = await readClubSnapshot();
    if (!snapshot.members.some((m) => m.id === actor.memberId)) {
      return Response.json({ error: "부원 목록에 없는 계정이에요." }, { status: 403 });
    }

    const sheets = getSheetsClient();
    const options = { systemSpreadsheetId: getSystemSpreadsheetId() };

    // 교환 요청 카드면 교환요청 탭을 읽어(만료 처리 포함) 겹치는 '대기' 요청이 있는지 본다
    const isSwap = decodeProposalId(proposalId)?.k === "swap";
    const swaps = isSwap ? await syncSwaps(sheets, options.systemSpreadsheetId, snapshot) : null;

    const resolved = resolveProposal(snapshot, actor, { proposalId, choice }, swaps?.pending ?? []);
    if ("error" in resolved) return Response.json({ error: resolved.error }, { status: 400 });

    const { action, writesCells, swapRequest, newSheet } = resolved;
    if (!action.ok) return Response.json({ action, reply: appliedReply(action) });

    // 시트 생성: 새시트파일에 탭 추가 → 값·서식 → 연결된 시트 한 줄 (중간에 실패하면 탭을 지움)
    if (newSheet) {
      const fileId = snapshot.settings.newSheetFileId;
      const created = fileId
        ? await createDateListSheet(sheets, { fileId, systemSpreadsheetId: options.systemSpreadsheetId, newSheet })
        : ({ ok: false, reason: "설정 탭에 '새시트파일'이 없어서 시트를 만들 수 없어요." } as const);
      const done = created.ok
        ? { ...action, newSheet: { ...newSheet, sheet: { ...newSheet.sheet, sheetId: fileId! }, url: created.url } }
        : { ...action, ok: false, reason: created.reason };
      return Response.json({ action: done, reply: appliedReply(done) });
    }

    if (swapRequest && swaps) {
      await appendSwapRequest(sheets, options.systemSpreadsheetId, swaps.table.header, swapRequest);
    }
    const done = writesCells
      ? await executeAction(sheets, snapshot, action, options)
      : await sendNotifications(sheets, action, options);
    return Response.json({ action: done, reply: appliedReply(done), ...(swapRequest ? { request: swapRequest } : {}) });
  } catch (error) {
    console.error("[POST /api/chat/confirm]", error);
    return Response.json({ error: "실행 중 문제가 생겼어요. 시트를 확인해 주세요." }, { status: 500 });
  } finally {
    // 시트를 썼을 수 있으니 /api/sheets 캐시를 비워, 화면이 바로 다시 읽을 때 바뀐 내용을 받게
    invalidateSnapshot();
  }
}
