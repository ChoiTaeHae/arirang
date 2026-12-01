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
import { loadSnapshot } from "@/lib/sheets/snapshot-cache";
import { syncSwaps } from "@/lib/agent/swap-store";
import { expiredRequests } from "@/lib/agent/tools/swap";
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
    // 화면 polling 과 같은 캐시를 쓴다 (구글 읽기 한도 분당 60회, lib/sheets/snapshot-cache.ts).
    // 조회·제안만 하므로 몇 초 묵은 값이어도 되고, 실행(/api/chat/confirm)은 시트를 새로 읽어 다시 검사한다.
    snapshot = await loadSnapshot();
    // 교환요청 탭은 스냅샷에 이미 있음. 만료 처리할 요청이 있을 때만 탭을 다시 읽어 상태를 적는다
    const now = new Date();
    if (expiredRequests(snapshot.swaps, now).length > 0) {
      pending = (await syncSwaps(getSheetsClient(), getSystemSpreadsheetId(), snapshot, now)).pending;
    } else {
      pending = snapshot.swaps.filter((r) => r.status === "대기");
    }
  } catch (error) {
    console.error("[POST /api/chat] 시트 읽기 실패", error);
    return Response.json({ error: "구글 시트를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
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
    // 답 도중 실패(예: 도구 결과 뒤 마무리 문장 단계)를 서버 로그에 남긴다. 화면은 카드가 이미 나왔으면 안내를 붙이지 않음
    onError: ({ error }) => {
      const e = error as { name?: string; statusCode?: number; message?: string };
      console.error("[POST /api/chat] 답 생성 중 실패", e?.name, e?.statusCode ?? "", e?.message?.slice(0, 200));
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
