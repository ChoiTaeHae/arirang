/**
 * T2 완료 확인 — LLM 없이 도구 함수만 불러서 시연 시나리오가 나오는지 본다.
 *   npm run check:tools
 *
 * 입력은 가짜 스냅샷(lib/mock/snapshot.ts). 시트 쓰기는 가짜 시트 클라이언트로 칸 위치만 확인한다
 * (v0.4 형식: 찬양 날짜 머리글 "12/8 (화)", 아침묵상 날짜목록).
 */
import assert from "node:assert/strict";
import type { sheets_v4 } from "googleapis";
import type { DemoSession } from "@/lib/types";
import { mockSnapshot } from "@/lib/mock/snapshot";
import {
  assignDuty,
  assignmentNotifications,
  candidateCard,
  executeAction,
  findMember,
  getDuties,
  listCandidates,
  requestApplications,
} from "@/lib/agent/tools";
import { josa } from "@/lib/agent/tools/korean";
import { checkSwap, createSwapRequest, expiredRequests, planSwapAccept, rejectNotifications } from "@/lib/agent/tools/swap";
import { proposeSwap, resolveProposal } from "@/lib/agent/proposals";
import { searchDocs } from "@/lib/agent/tools/docs";
import { appendNotifications, isSameDay, writeDutyCell } from "@/lib/sheets/write";

const snap = structuredClone(mockSnapshot);
const praise = snap.boards[0].sheet.category; // 첫 번째 배치표 (가짜 데이터: 찬양)
const leader: DemoSession = { memberId: "m01", name: "김가람", permission: "임원" }; // 대표
const member: DemoSession = { memberId: "m11", name: "한별빛", permission: "부원" };

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function main() {
  console.log("도구 함수 확인 (가짜 데이터)\n");

  await check("조사: 한별빛이 / 오은솔은 / 싱어로 / 싱어 1을 / 싱어 2를", () => {
    assert.equal(josa("한별빛", "이/가"), "한별빛이");
    assert.equal(josa("오은솔", "은/는"), "오은솔은");
    assert.equal(josa("싱어", "으로/로"), "싱어로");
    assert.equal(josa("싱어 1", "을/를"), "싱어 1을");
    assert.equal(josa("싱어 2", "을/를"), "싱어 2를");
  });

  await check("findMember: '별빛이' → 한별빛, '솔' → 여러 명", () => {
    assert.equal(findMember(snap, "별빛이").member?.name, "한별빛");
    const sol = findMember(snap, "솔");
    assert.equal(sol.member, null);
    assert.ok(sol.candidates.length >= 2);
  });

  await check("getDuties: 12/8 서도담 = 두 시트에 하나씩", () => {
    const d = getDuties(snap, { date: "2026-12-08", name: "서도담" });
    assert.equal(d.length, 2);
    assert.equal(new Set(d.map((x) => x.category)).size, 2);
  });

  await check("listCandidates: 12/8 한별빛 빠짐 → [오은솔 0회, 장하늘 1회] (추천 없음)", () => {
    const r = listCandidates(snap, { category: praise, date: "2026-12-08", name: "한별빛" });
    assert.ok(r.ok);
    assert.deepEqual(r.candidates, [
      { name: "오은솔", count: 0 },
      { name: "장하늘", count: 1 },
    ]);
    const card = candidateCard(r);
    assert.ok(!/추천|1순위|가장 적/.test(JSON.stringify(card)), "추천 문구가 없어야 함");
    console.log("     질문:", card.question);
    console.log("     과정:", card.steps.join(" / "));
  });

  await check("listCandidates: 자리 없는 사람·신청 탭 없는 시트는 거절", () => {
    assert.equal(listCandidates(snap, { category: praise, date: "2026-12-08", name: "오은솔" }).ok, false);
    const noApply = structuredClone(snap);
    noApply.boards[0].applications = [];
    assert.equal(listCandidates(noApply, { category: praise, date: "2026-12-08", name: "한별빛" }).ok, false);
  });

  const input = { category: praise, date: "2026-12-08", role: "싱어", seq: 1, from: "한별빛", to: "오은솔" };

  await check("assignDuty: 대표가 오은솔 선택 → 칸 1개 + 오은솔 알림 1건, 한별빛 알림 없음", () => {
    const a = assignDuty(snap, leader, input);
    assert.ok(a.ok, a.reason);
    assert.deepEqual(a.changedCells, [
      { category: praise, date: "2026-12-08", role: "싱어", seq: 1, before: "한별빛", after: "오은솔" },
    ]);
    assert.deepEqual(a.notifications.map((n) => n.to), ["오은솔"]);
    console.log("     알림:", a.notifications[0].content);
  });

  await check("assignDuty: 부원은 거절, 신청 안 한 사람·그날 자리 있는 사람도 거절", () => {
    assert.equal(assignDuty(snap, member, input).ok, false);
    assert.equal(assignDuty(snap, leader, { ...input, to: "정마루" }).ok, false); // 싱어 신청 안 함
    assert.equal(assignDuty(snap, leader, { ...input, to: "서도담" }).ok, false); // 그날 싱어 2
    assert.equal(assignDuty(snap, leader, { ...input, from: "장하늘" }).ok, false); // 시트 값과 다름
  });

  await check("배치 알림: 12/8 서도담은 두 시트 역할을 묶어 1건", () => {
    const ns = assignmentNotifications(snap, "2026-12-08");
    const mine = ns.filter((n) => n.to === "서도담");
    assert.equal(mine.length, 1);
    assert.equal(new Set(ns.map((n) => n.to)).size, ns.length, "사람마다 1건");
    console.log("     알림:", mine[0].content);
  });

  await check("신청 받기 알림: 신청 탭에 있는 사람 전원에게 1건씩", () => {
    const r = requestApplications(snap, { category: praise, date: "2026-12-15" });
    assert.ok(r.ok);
    const expected = new Set(snap.boards[0].applications.map((a) => a.name));
    assert.equal(r.recipients.length, expected.size);
    assert.equal(r.notifications.length, expected.size);
    console.log("     알림:", r.notifications[0].content);
  });

  // ---------------- 시트 쓰기: 가짜 클라이언트 (v0.4 형식)
  await check("isSameDay: '12/8 (화)' = 2026-12-08, 일련번호도 OK", () => {
    assert.ok(isSameDay("12/8 (화)", "2026-12-08"));
    assert.ok(!isSameDay("12/1 (화)", "2026-12-08"));
    assert.ok(isSameDay(46364, "2026-12-08"));
  });

  const board = snap.boards[0];
  const label = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} (화)`;
  const gridRows: (string | number)[][] = [
    ["빛소리 찬양팀 섬김 배치표"],
    [],
    ["안내문"],
    [],
    ["역할", "순번", ...board.dates.map(label)],
    ...board.slots.map((s) => [s.role, s.seq ?? "", ...s.assignees.map((a) => a ?? "")]),
    ["이름", "배치 횟수"],
    ["강바다", 2],
  ];
  const listRows: string[][] = [
    ["11월 아묵 섬김", "30 월", "김가람"],
    ["12월 아묵 섬김", "1 화", "최라온"],
    ["", "3 목", "이나래"],
    ["", "8 화", "서도담"],
    ["", "10 목", "강바다"],
  ];
  const writes: { range: string; values: unknown }[] = [];
  const fake = (rows: unknown[][], tabs: string[]) =>
    ({
      spreadsheets: {
        get: async () => ({ data: { sheets: tabs.map((title) => ({ properties: { title } })) } }),
        values: {
          get: async ({ range }: { range: string }) => ({
            data: {
              values: range.includes("알림함")
                ? [["id", "받는사람", "내용", "관련", "날짜", "생성시각", "읽음", "요청id"]]
                : rows,
            },
          }),
          update: async (req: { range: string; requestBody: { values: unknown } }) => {
            writes.push({ range: req.range, values: req.requestBody.values });
            return { data: {} };
          },
          append: async (req: { range: string; requestBody: { values: unknown } }) => {
            writes.push({ range: req.range, values: req.requestBody.values });
            return { data: { updates: { updatedRange: "'알림함'!A2:H2" } } };
          },
        },
      },
    }) as unknown as sheets_v4.Sheets;

  await check("writeDutyCell (배치표형): 12/8 싱어 1 = 배치표 E12", async () => {
    const r = await writeDutyCell(fake(gridRows, ["신청", "배치표"]), "x", {
      date: "2026-12-08",
      role: "싱어",
      seq: 1,
      before: "한별빛",
      after: "오은솔",
    });
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.ranges, ["'배치표'!E12"]);
  });

  await check("writeDutyCell (날짜목록형): 12/10 = 아묵 섬김 C5", async () => {
    const r = await writeDutyCell(fake(listRows, ["아묵 섬김"]), "x", {
      date: "2026-12-10",
      role: "담당",
      seq: null,
      before: "강바다",
      after: "권한결",
    });
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.ranges, ["'아묵 섬김'!C5"]);
  });

  await check("writeDutyCell: 시트 값이 다르면 쓰지 않음", async () => {
    writes.length = 0;
    const r = await writeDutyCell(fake(gridRows, ["배치표"]), "x", {
      date: "2026-12-08",
      role: "싱어",
      seq: 1,
      before: "장하늘",
      after: "오은솔",
    });
    assert.equal(r.ok, false);
    assert.equal(writes.length, 0);
  });

  await check("appendNotifications: 머리글 순서대로 한 줄 (요청id는 빈칸)", async () => {
    writes.length = 0;
    const [n] = assignmentNotifications(snap, "2026-12-08").filter((x) => x.to === "서도담");
    const r = await appendNotifications(fake([], []), "system", [n]);
    assert.ok(r.ok);
    const row = (writes[0].values as unknown[][])[0];
    assert.deepEqual(row.slice(1, 3), ["서도담", n.content]);
    assert.equal(row[6], false);
    assert.equal(row[7], "");
  });

  await check("executeAction: 칸 쓰기 → 알림 추가", async () => {
    writes.length = 0;
    const s = structuredClone(snap);
    s.boards[0].sheet.sheetId = "praise";
    const a = assignDuty(s, leader, input);
    const done = await executeAction(fake(gridRows, ["신청", "배치표"]), s, a, { systemSpreadsheetId: "system" });
    assert.ok(done.ok, done.reason);
    assert.deepEqual(
      writes.map((w) => w.range),
      ["'배치표'!E12", "'알림함'!A1"],
    );
  });

  // ---------------- T4 교환 요청 (강바다 12/10 ↔ 권한결 12/14)
  const morning = snap.boards.find((b) => b.sheet.mode === "당사자 교환")!.sheet.category;
  const bada: DemoSession = { memberId: "m06", name: "강바다", permission: "부원" };
  const gyeol: DemoSession = { memberId: "m15", name: "권한결", permission: "부원" };
  const swapIn = { category: morning, fromDate: "2026-12-10", toDate: "2026-12-14" };

  await check("교환 요청 카드: 강바다 12/10 ↔ 권한결 12/14, 권한결에게 요청id 달린 알림", () => {
    const p = proposeSwap(snap, bada, swapIn, []);
    assert.ok(!("ok" in p), "카드가 나와야 함");
    if ("ok" in p) return;
    assert.equal(p.question, "12/10(목) 강바다 ↔ 12/14(월) 권한결 교환을 권한결에게 요청할까요?");
    assert.equal(p.action.notifications[0].to, "권한결");
    assert.ok(p.action.notifications[0].requestId?.startsWith("s-"));
    console.log("     알림:", p.action.notifications[0].content);
  });

  await check("교환 요청 거절 조건: 남의 날짜·같은 날짜·지난 날짜·찬양 시트·겹치는 대기 요청", () => {
    assert.equal(checkSwap(snap, gyeol, swapIn, []).ok, false); // 12/10은 강바다 날짜
    assert.equal(checkSwap(snap, bada, { ...swapIn, toDate: "2026-12-10" }, []).ok, false);
    assert.equal(checkSwap(snap, bada, { ...swapIn, toDate: "2026-12-01" }, []).ok, false);
    assert.equal(checkSwap(snap, bada, { ...swapIn, category: praise }, []).ok, false);
    const ok = checkSwap(snap, bada, swapIn, []);
    assert.ok(ok.ok);
    const { request } = createSwapRequest(snap, ok, swapIn);
    assert.equal(checkSwap(snap, bada, swapIn, [request]).ok, false);
  });

  await check("확인(confirm): 교환요청 줄 '대기' + 알림만, 칸은 안 바뀜", () => {
    const p = proposeSwap(snap, bada, swapIn, []);
    if ("ok" in p) throw new Error(p.reason);
    const r = resolveProposal(snap, bada, { proposalId: p.id }, []);
    assert.ok(!("error" in r));
    if ("error" in r) return;
    assert.equal(r.writesCells, false);
    assert.equal(r.action.changedCells.length, 0);
    assert.equal(r.swapRequest?.status, "대기");
    assert.equal(r.swapRequest?.to, "권한결");
  });

  await check("수락: 두 칸 맞바꿈 + 강바다·김가람(대표) 알림 / 받은 사람만 수락", () => {
    const ok = checkSwap(snap, bada, swapIn, []);
    assert.ok(ok.ok);
    const { request } = createSwapRequest(snap, ok, swapIn);
    assert.equal(planSwapAccept(snap, bada, request).ok, false); // 요청자 본인은 수락 못 함
    const a = planSwapAccept(snap, gyeol, request);
    assert.ok(a.ok, a.reason);
    assert.deepEqual(
      a.changedCells.map((c) => [c.date, c.before, c.after]),
      [
        ["2026-12-10", "강바다", "권한결"],
        ["2026-12-14", "권한결", "강바다"],
      ],
    );
    assert.deepEqual(a.notifications.map((n) => n.to).sort(), ["강바다", "김가람"].sort());
    a.notifications.forEach((n) => console.log("     알림:", n.content));
  });

  await check("수락 전에 시트가 바뀌면 거절, 거절 알림은 요청자에게만, 24시간 지나면 만료", () => {
    const ok = checkSwap(snap, bada, swapIn, []);
    assert.ok(ok.ok);
    const { request } = createSwapRequest(snap, ok, swapIn, new Date("2026-12-08T09:00:00+09:00"));
    const changed = structuredClone(snap);
    const b = changed.boards.find((x) => x.sheet.category === morning)!;
    b.slots[0].assignees[b.dates.indexOf("2026-12-14")] = "황보람";
    assert.equal(planSwapAccept(changed, gyeol, request).ok, false);
    assert.deepEqual(rejectNotifications(snap, request).map((n) => n.to), ["강바다"]);
    assert.equal(expiredRequests([request], new Date("2026-12-09T08:00:00+09:00")).length, 0);
    assert.equal(expiredRequests([request], new Date("2026-12-09T09:30:00+09:00")).length, 1);
  });

  await check("appendNotifications: 요청id 열에 교환 요청 id", async () => {
    writes.length = 0;
    const p = proposeSwap(snap, bada, swapIn, []);
    if ("ok" in p) throw new Error(p.reason);
    await appendNotifications(fake([], []), "system", p.action.notifications);
    const row = (writes[0].values as unknown[][])[0];
    assert.equal(row[7], p.action.notifications[0].requestId);
  });

  // ---------------- T5 문서함 검색
  await check("searchDocs: '입회원서 어딨어?' → 입회원서 1건 (링크 그대로)", () => {
    const r = searchDocs(snap, "입회원서 어딨어?");
    assert.ok(r.ok);
    assert.deepEqual(r.docs.map((d) => d.title), ["입회원서"]);
    assert.equal(r.docs[0].url, snap.docs.find((d) => d.title === "입회원서")!.url);
  });

  await check("searchDocs: 설명으로도 찾고(회비), 분류로 거르고, 없으면 문서 목록 제안", () => {
    const fee = searchDocs(snap, "회비");
    assert.ok(fee.ok && fee.docs[0].title.includes("회비"));
    const rules = searchDocs(snap, "회칙 좀 줘");
    assert.ok(rules.ok && rules.docs[0].title.includes("회칙"));
    const notice = searchDocs(snap, "회비", "서류");
    assert.equal(notice.ok, false); // 회비 안내는 '공지'
    const none = searchDocs(snap, "졸업앨범");
    assert.equal(none.ok, false);
    if (!none.ok) assert.equal(none.suggestions.length, snap.docs.length);
  });

  console.log(`\n${passed}개 통과`);
}

main().catch((e) => {
  console.error("\n✗ 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
});
