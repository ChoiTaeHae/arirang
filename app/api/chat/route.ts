/**
 * POST /api/chat — 아리랑 에이전트 (tasks.md 3.2)
 *
 * 요청: { messages: UIMessage[] (AI SDK useChat 형식), actor: DemoSession }
 * 응답: UI 메시지 스트림 (useChat 의 DefaultChatTransport 가 그대로 받음)
 *
 * - LLM 은 조회·제안 도구만 쓴다 (lib/agent/chat-tools.ts). 시트를 바꾸는 도구는 없다.
 * - 제안 도구의 결과(ActionProposal)는 `tool-<도구이름>` part 의 output 으로 화면에 간다 → 확인 카드.
 * - 확인은 POST /api/chat/confirm (LLM 없이 코드만).
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import type { DemoSession, SwapRequest } from "@/lib/types";
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";
import { readClubSnapshot } from "@/lib/sheets/read";
import { syncSwaps } from "@/lib/agent/swap-store";
import { getModel } from "@/lib/llm";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import { createChatTools } from "@/lib/agent/chat-tools";

export const maxDuration = 30;

interface ChatBody {
  messages?: UIMessage[];
  actor?: DemoSession;
}

export async function POST(req: Request) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return Response.json({ error: "요청 형식이 잘못됐어요." }, { status: 400 });
  }
  const { messages, actor } = body;
  if (!Array.isArray(messages) || !actor?.memberId) {
    return Response.json({ error: "messages 와 actor 가 필요해요." }, { status: 400 });
  }

  let snapshot;
  let pending: SwapRequest[] = [];
  try {
    snapshot = await readClubSnapshot();
    // 교환 시트가 있을 때만 교환요청 탭을 읽는다 (만료 처리 포함)
    if (snapshot.boards.some((b) => b.sheet.mode === "당사자 교환")) {
      pending = (await syncSwaps(getSheetsClient(), getSystemSpreadsheetId(), snapshot)).pending;
    }
  } catch (error) {
    console.error("[POST /api/chat] 시트 읽기 실패", error);
    return Response.json({ error: "구글 시트를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
  if (!snapshot.members.some((m) => m.id === actor.memberId)) {
    return Response.json({ error: "부원 목록에 없는 계정이에요. 다시 로그인해 주세요." }, { status: 403 });
  }

  const result = streamText({
    model: getModel(),
    instructions: buildSystemPrompt(snapshot, actor),
    messages: await convertToModelMessages(messages),
    tools: createChatTools(snapshot, actor, pending),
    stopWhen: isStepCount(5),
    maxRetries: 0, // 재시도·예비 모델은 lib/llm.ts 가 처리
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
