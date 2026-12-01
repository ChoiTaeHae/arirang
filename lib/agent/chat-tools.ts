/**
 * LLM에게 주는 도구 목록 (/api/chat)
 *
 * - 조회 도구와 **제안 도구만** 있다. 시트를 바꾸거나 알림을 보내는 실행 도구는 없다
 *   → 확인 없이 시트가 바뀌는 길이 없음 (실행은 /api/chat/confirm 에서 코드만).
 * - 계산은 모두 lib/agent/tools 의 규칙 기반 함수. 도구 안에서 시트 이름을 if 로 비교하지 않는다.
 * - 제안 도구의 결과는 ActionProposal(lib/chat.ts) 모양 → 화면이 확인 카드로 그린다.
 *   실패하면 { ok: false, reason, suggestions? }.
 * - 도구가 예외를 던져도 /api/chat 이 500 으로 끝나지 않게, 예외는 { ok: false, reason } 결과로 LLM 에 돌려준다
 *   (guardTools). LLM 은 그 사유를 글로 답한다.
 */
import { tool } from "ai";
import { z } from "zod";
import type { Category, ClubSnapshot, DemoSession, SwapRequest } from "@/lib/types";
import { DOC_KINDS, WEEKDAYS } from "@/lib/types";
import { findMember, getDuties, roleLabel, searchDocs } from "./tools";
import { checkRoom } from "./tools/room";
import {
  proposeApplications,
  proposeAssignmentNotice,
  proposeCandidates,
  proposeCreateSheet,
  proposeReserve,
  proposeSwap,
} from "./proposals";
import { MAX_SHEET_DAYS, SHEET_WEEKDAYS } from "./tools/create-sheet";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");

/** pending = 교환요청 탭의 '대기' 요청 (만료 전) */
export function createChatTools(snapshot: ClubSnapshot, actor: DemoSession, pending: SwapRequest[] = []) {
  const sheetNames: string[] = [
    ...snapshot.boards.map((b) => b.sheet.category),
    ...(snapshot.room ? [snapshot.room.sheet.category] : []),
  ];
  const sheet = z.string().describe(`연결된 시트 이름: ${sheetNames.join(" / ")}`);
  const known = (name: string): name is Category => sheetNames.includes(name);
  const unknownSheet = (name: string) => ({
    ok: false as const,
    reason: `'${name}' 시트는 연결되어 있지 않아요.`,
    suggestions: sheetNames,
  });

  return guardTools({
    getDuties: tool({
      description: "배치표·날짜목록 시트에서 누가 무엇을 맡았는지 조회한다. 날짜·사람·시트로 거를 수 있다.",
      inputSchema: z.object({
        date: date.optional(),
        from: date.optional().describe("기간 시작 (예: 이번 주 월요일)"),
        to: date.optional().describe("기간 끝"),
        name: z.string().optional().describe("부원 이름 (성 포함)"),
        sheet: sheet.optional(),
      }),
      execute: async ({ date: d, from, to, name, sheet: s }) => {
        if (s && !known(s)) return unknownSheet(s);
        const duties = getDuties(snapshot, { date: d, name, category: s as Category | undefined })
          .filter((x) => (!from || x.date >= from) && (!to || x.date <= to))
          .map((x) => ({ sheet: x.category, date: x.date, role: roleLabel(x.role, x.seq), name: x.name }));
        return { ok: true, count: duties.length, duties: duties.slice(0, 80) };
      },
    }),

    findMember: tool({
      description: "이름 일부나 조사가 붙은 이름으로 부원을 찾는다. 여러 명이면 candidates 로 돌려준다.",
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => {
        const r = findMember(snapshot, query);
        return {
          member: r.member ? { name: r.member.name, permission: r.member.permission, position: r.member.position } : null,
          candidates: r.candidates.map((m) => m.name),
        };
      },
    }),

    listCandidates: tool({
      description:
        "누가 배치된 날에 못 하게 됐을 때, 대신할 수 있는 사람 목록(그날 그 역할 신청 ∧ 그날 자리 없음, 배치 횟수 순)으로 확인 카드를 만든다. 추천하지 않는다. 고르는 것은 대표. 시트는 아직 안 바뀐다.",
      inputSchema: z.object({
        sheet,
        date,
        name: z.string().describe("못 하게 된 사람 (성 포함 이름)"),
        role: z.string().optional().describe("그날 자리가 둘 이상일 때만: 역할 이름"),
        seq: z.number().int().nullable().optional().describe("그날 자리가 둘 이상일 때만: 순번"),
      }),
      execute: async ({ sheet: s, date: d, name, role, seq }) => {
        if (!known(s)) return unknownSheet(s);
        return proposeCandidates(snapshot, actor, { category: s, date: d, name, role, seq });
      },
    }),

    prepareAssignmentNotice: tool({
      description:
        "그 날짜에 배치된 사람들에게 보낼 배치 알림 확인 카드를 만든다 (같은 사람 같은 날 여러 역할은 1건). 보내는 것은 사용자가 확인한 뒤.",
      inputSchema: z.object({ date, sheet: sheet.optional().describe("한 시트만 알릴 때") }),
      execute: async ({ date: d, sheet: s }) => {
        if (s && !known(s)) return unknownSheet(s);
        return proposeAssignmentNotice(snapshot, actor, { date: d, category: s as Category | undefined });
      },
    }),

    requestApplications: tool({
      description:
        "신청 탭이 있는 시트에서, 신청 탭에 있는 사람 전원에게 '가능한 날짜를 체크해 주세요' 알림 확인 카드를 만든다.",
      inputSchema: z.object({
        sheet,
        date: date.optional().describe("신청 받을 날짜 (있으면)"),
        deadline: z.string().optional().describe("마감 (예: '12/5(금)')"),
      }),
      execute: async ({ sheet: s, date: d, deadline }) => {
        if (!known(s)) return unknownSheet(s);
        return proposeApplications(snapshot, actor, { category: s, date: d, deadline });
      },
    }),

    searchDocs: tool({
      description:
        "동아리 문서함(입회원서, 회칙, 공지, 시트 링크 등)에서 문서를 찾아 제목·링크·설명을 돌려준다. 링크는 이 결과에 있는 것만 쓴다.",
      inputSchema: z.object({
        query: z.string().describe("찾을 말만 (예: '입회원서', '회비', '회칙')"),
        kind: z.enum(DOC_KINDS).optional().describe("분류로 거를 때만"),
      }),
      execute: async ({ query, kind }) => searchDocs(snapshot, query, kind),
    }),

    requestSwap: tool({
      description:
        "당사자 교환 시트(날짜마다 한 사람)에서, 대화하는 사람 본인의 날짜(fromDate)를 다른 사람의 날짜(toDate)와 맞바꾸자는 요청 카드를 만든다. 상대 날짜는 사용자가 고른 것만 쓴다(아리랑이 정하지 않음). 상대가 수락해야 실제로 바뀐다. 상대 날짜를 모르면 먼저 getDuties 로 그 시트의 남은 날짜와 담당자를 보여 주고 고르게 한다.",
      inputSchema: z.object({
        sheet,
        fromDate: date.describe("본인이 못 하는 날짜 YYYY-MM-DD"),
        toDate: date.describe("바꾸고 싶은 상대 날짜 YYYY-MM-DD"),
      }),
      execute: async ({ sheet: s, fromDate, toDate }) => {
        if (!known(s)) return unknownSheet(s);
        return proposeSwap(snapshot, actor, { category: s, fromDate, toDate }, pending);
      },
    }),

    checkRoom: tool({
      description:
        "타임테이블(동방 등 30분 칸 × 월~금) 조회. 그 요일의 예약·행사와 빈 시간대를 돌려주고, 시간을 주면 그 시간이 모두 비었는지도 알려 준다. 시트를 바꾸지 않는다.",
      inputSchema: z.object({
        day: z.enum(WEEKDAYS).describe("요일 (이번 주)"),
        start: z.string().optional().describe("물어본 시작 시각 'HH:mm' (예: 3시 → '15:00')"),
        end: z.string().optional().describe("끝 시각 'HH:mm' (포함 안 함). 없으면 30분"),
      }),
      execute: async (input) => checkRoom(snapshot, input),
    }),

    reserveRoom: tool({
      description:
        "타임테이블 빈칸 예약 확인 카드를 만든다. 예약자는 대화하는 사람 본인. 30분 칸이 모두 비어 있을 때만 카드가 나오고, 하나라도 차 있으면 { ok:false, reason, suggestions(같은 날 빈 시간) }. 실제 기록은 사용자가 카드에서 확인한 뒤.",
      inputSchema: z.object({
        day: z.enum(WEEKDAYS).describe("요일 (이번 주)"),
        start: z.string().describe("시작 'HH:mm' (예: 오후 3시 → '15:00')"),
        end: z.string().optional().describe("끝 'HH:mm' (포함 안 함, 예: 4시까지 → '16:00'). 없으면 30분"),
      }),
      execute: async (input) => proposeReserve(snapshot, actor, input),
    }),

    createSheet: tool({
      description: `새 당번표처럼 '날짜마다 한 사람'인 시트(날짜목록형, 당사자 교환)를 만드는 확인 카드를 만든다. 사용자의 말에서 설정값만 뽑아 넣는다. 날짜 목록과 첫 배치(대상을 순서대로 돌림)는 코드가 만든다. 한 번에 ${MAX_SHEET_DAYS}일까지. 시트는 사용자가 카드에서 확인해야 만들어진다.`,
      inputSchema: z.object({
        name: z.string().describe("시트 이름 = 새 탭 이름 (예: '청소 당번표')"),
        category: z.string().describe("짧은 이름 = 화면 탭 이름, 연결된 시트와 겹치지 않게 (예: '청소')"),
        startDate: date.describe("시작일 YYYY-MM-DD (예: '12월'이면 그 달 1일)"),
        endDate: date.describe("종료일 YYYY-MM-DD, 포함 (예: '12월'이면 그 달 마지막 날)"),
        weekdays: z.array(z.enum(SHEET_WEEKDAYS)).min(1).describe("하는 요일 (예: 월~목 → ['월','화','수','목'])"),
        members: z
          .array(z.string())
          .optional()
          .describe("돌아가며 맡을 사람 이름(성 포함). 부원 전체면 넣지 않는다"),
      }),
      execute: async (input) => {
        if (!snapshot.settings.newSheetFileId) {
          return { ok: false as const, reason: "설정 탭에 '새시트파일'이 없어서 아직 시트를 만들 수 없어요." };
        }
        return proposeCreateSheet(snapshot, actor, input);
      },
    }),
  });
}

/** 도구 예외 → 실패 결과. 이 도구들은 시트를 쓰지 않으므로 그대로 실패로 돌려도 안전하다 */
const TOOL_ERROR_REASON = "이 요청을 처리하는 중에 문제가 생겼어요. 다른 말로 다시 부탁하거나 잠시 뒤 다시 시도해 주세요.";

function guardTools<T extends Record<string, { execute?: unknown }>>(tools: T): T {
  for (const [name, t] of Object.entries(tools)) {
    const run = t.execute;
    if (typeof run !== "function") continue;
    t.execute = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        console.error(`[아리랑 도구 ${name}]`, error);
        return { ok: false as const, reason: TOOL_ERROR_REASON };
      }
    };
  }
  return tools;
}
