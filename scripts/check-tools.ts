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
import { checkRoom, planReserve } from "@/lib/agent/tools/room";
import { proposeReserve } from "@/lib/agent/proposals";
import { appendNotifications, isSameDay, writeDutyCell } from "@/lib/sheets/write";
import {
  dateListValues,
  describePeriod,
  describeWeekdays,
  planCreateSheet,
  sheetDates,
  weekStartRows,
  type CreateSheetInput,
} from "@/lib/agent/tools/create-sheet";
import { proposeCreateSheet } from "@/lib/agent/proposals";
import { createDateListSheet } from "@/lib/sheets/create";
import { parseDateList } from "@/lib/sheets/read";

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

  // ---------------- T7 시트 생성 (날짜목록형)
  const cleanIn: CreateSheetInput = {
    name: "청소 당번표",
    category: "청소",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    weekdays: ["월", "화", "수", "목"],
  };

  await check("시트 생성 날짜: 12월 월~목 = 19일 (12/1 화 ~ 12/31 목), 요약 '12월 월~목'", () => {
    const dates = sheetDates(cleanIn.startDate, cleanIn.endDate, ["월", "화", "수", "목"])!;
    assert.equal(dates.length, 19);
    assert.equal(dates[0], "2026-12-01");
    assert.equal(dates.at(-1), "2026-12-31");
    assert.ok(!dates.includes("2026-12-04")); // 금 없음
    assert.ok(dates.includes("2026-12-07")); // 월 있음
    assert.equal(describePeriod("2026-12-01", "2026-12-31"), "12월");
    assert.equal(describePeriod("2026-12-03", "2026-12-20"), "12/3~12/20");
    assert.equal(describeWeekdays(["월", "화", "수", "목"]), "월~목");
    assert.equal(describeWeekdays(["월", "수", "금"]), "월·수·금");
  });

  await check("시트 생성 돌림 배치: 전체 = 부원 탭 순서, 이름 목록 = 말한 순서 (조사·일부 이름도 찾음)", () => {
    const all = planCreateSheet(snap, leader, cleanIn);
    assert.ok(all.ok);
    if (!all.ok) return;
    const names = snap.members.map((m) => m.name);
    assert.deepEqual(all.newSheet.items.slice(0, 3).map((i) => i.name), names.slice(0, 3));
    assert.equal(all.newSheet.items[16].name, names[0]); // 16명 다음은 다시 처음
    assert.deepEqual(
      { kind: all.newSheet.sheet.kind, mode: all.newSheet.sheet.mode, tab: all.newSheet.sheet.tab },
      { kind: "날짜목록", mode: "당사자 교환", tab: "청소 당번표" },
    );
    const some = planCreateSheet(snap, leader, { ...cleanIn, members: ["오은솔", "장하늘", "별빛이"] });
    assert.ok(some.ok);
    if (some.ok) {
      assert.deepEqual(some.newSheet.items.slice(0, 4).map((i) => i.name), ["오은솔", "장하늘", "한별빛", "오은솔"]);
    }
  });

  await check("시트 생성 거절: 부원 / 이름·짧은 이름 중복 / 0일 / 62일 초과 / 없는 부원 / 다른 해", () => {
    const reason = (actor: DemoSession, patch: Partial<CreateSheetInput>) => {
      const r = planCreateSheet(snap, actor, { ...cleanIn, ...patch });
      assert.equal(r.ok, false, JSON.stringify(patch));
      return r.ok ? "" : r.reason;
    };
    assert.match(reason(member, {}), /대표나 임원/);
    assert.match(reason(leader, { name: snap.boards[1].sheet.name }), /이미 연결/);
    assert.match(reason(leader, { category: praise }), /이미 다른 시트/);
    assert.match(reason(leader, { startDate: "2026-12-05", endDate: "2026-12-06" }), /날짜가 없어요/);
    assert.match(
      reason(leader, { startDate: "2026-01-01", endDate: "2026-12-31", weekdays: ["월", "화", "수", "목", "금"] }),
      /62일까지/,
    );
    assert.match(reason(leader, { members: ["오은솔", "홍길동"] }), /홍길동/);
    assert.match(reason(leader, { startDate: "2027-01-04", endDate: "2027-01-29" }), /2026년/);
  });

  await check("시트 생성 값: A 그 달 첫 줄 'N월 이름' · B '1 화' · C 이름, 주마다 테두리 줄 → 읽기와 같은 날짜", () => {
    const plan = planCreateSheet(snap, leader, { ...cleanIn, startDate: "2026-11-30", endDate: "2026-12-10" });
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const values = dateListValues(plan.newSheet);
    assert.deepEqual(values[0], ["11월 청소 당번표", "30 월", "김가람"]);
    assert.deepEqual(values[1], ["12월 청소 당번표", "1 화", "이나래"]);
    assert.equal(values[2][0], "");
    assert.deepEqual(weekStartRows(plan.newSheet.items), [4]); // 12/7(월)부터 새 주
    const read = parseDateList(plan.newSheet.sheet, values, 2026);
    assert.deepEqual(read.dates, plan.newSheet.items.map((i) => i.date));
    assert.deepEqual(read.slots[0].assignees, plan.newSheet.items.map((i) => i.name));
  });

  await check("시트 생성 카드 → 확인: 요약·질문·미리보기, 그 사이 같은 이름이 연결되면 거절", () => {
    const p = proposeCreateSheet(snap, leader, cleanIn);
    if ("ok" in p) throw new Error(p.reason);
    assert.equal(p.overview, "**12월 월~목 19일**, 하루 한 명씩 돌아가며 배치해요");
    assert.equal(p.question, "청소 당번표 시트를 만들까요?");
    assert.equal(p.context, "종류: 날짜목록 · 바꾸는 방식: 당사자 교환");
    assert.equal(p.action.type, "createSheet");
    assert.equal(p.action.newSheet?.items.length, 19);
    const r = resolveProposal(snap, leader, { proposalId: p.id });
    assert.ok(!("error" in r) && r.action.ok && r.newSheet?.items.length === 19);
    const later = structuredClone(snap);
    later.boards.push({ ...later.boards[1], sheet: { ...later.boards[1].sheet, name: "청소 당번표", category: "청소2" } });
    const again = resolveProposal(later, leader, { proposalId: p.id });
    assert.ok(!("error" in again) && !again.action.ok);
  });

  await check("createDateListSheet: 탭 추가 → 값 → 서식 → 연결된 시트 한 줄 / 실패하면 탭 지움", async () => {
    const plan = planCreateSheet(snap, leader, cleanIn);
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const calls: string[] = [];
    let appended: unknown[] = [];
    const fakeCreate = (failAppend: boolean) =>
      ({
        spreadsheets: {
          get: async () => ({ data: { sheets: [{ properties: { title: "시트1" } }] } }),
          batchUpdate: async (req: { requestBody: { requests: Record<string, unknown>[] } }) => {
            const kind = Object.keys(req.requestBody.requests[0])[0];
            calls.push(kind);
            return { data: kind === "addSheet" ? { replies: [{ addSheet: { properties: { sheetId: 77 } } }] } : {} };
          },
          values: {
            update: async (req: { range: string }) => {
              calls.push(`update ${req.range}`);
              return { data: {} };
            },
            get: async () => ({ data: { values: [["이름", "종류", "변경 방식", "시트ID", "관련", "탭", "안내"]] } }),
            append: async (req: { requestBody: { values: unknown[][] } }) => {
              if (failAppend) throw new Error("append 실패");
              appended = req.requestBody.values[0];
              calls.push("append");
              return { data: {} };
            },
          },
        },
      }) as unknown as sheets_v4.Sheets;

    const ok = await createDateListSheet(fakeCreate(false), {
      fileId: "FILE",
      systemSpreadsheetId: "system",
      newSheet: plan.newSheet,
    });
    assert.ok(ok.ok);
    if (ok.ok) assert.equal(ok.url, "https://docs.google.com/spreadsheets/d/FILE/edit#gid=77");
    assert.deepEqual(calls, ["addSheet", "update '청소 당번표'!A1:C19", "updateDimensionProperties", "append"]);
    assert.deepEqual(appended, ["청소 당번표", "날짜목록", "당사자 교환", "", "청소", "청소 당번표", ""]);

    calls.length = 0;
    const failed = await createDateListSheet(fakeCreate(true), {
      fileId: "FILE",
      systemSpreadsheetId: "system",
      newSheet: plan.newSheet,
    });
    assert.equal(failed.ok, false);
    assert.equal(calls.at(-1), "deleteSheet");
  });

  await check("writeDutyCell: 연결된 시트 `탭`이 있으면 그 탭 (첫 탭이 아니어도)", async () => {
    const w = { date: "2026-12-10", role: "담당", seq: null, before: "강바다", after: "권한결" };
    const r = await writeDutyCell(fake(listRows, ["시트1", "청소 당번표"]), "x", w, "청소 당번표");
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.ranges, ["'청소 당번표'!C5"]);
    const missing = await writeDutyCell(fake(listRows, ["시트1"]), "x", w, "청소 당번표");
    assert.equal(missing.ok, false);
  });

  // ---------------- T8 동방 빈칸 예약 (seed: 목 15:00 빈칸, 15:30·16:00 장하늘)
  const roomCat = snap.room!.sheet.category;

  await check("checkRoom: 목 15:00 비어 있음, 15:00~16:00은 아님, 장하늘 15:30~16:30", () => {
    const one = checkRoom(snap, { day: "목", start: "15:00" });
    assert.ok(one.ok && one.requested?.free === true);
    const hour = checkRoom(snap, { day: "목", start: "15:00", end: "16:00" });
    assert.ok(hour.ok && hour.requested?.free === false);
    assert.ok(hour.ok && hour.busy.some((b) => b.who === "장하늘" && b.start === "15:30" && b.end === "16:30"));
    if (hour.ok) console.log("     목 빈 시간:", hour.free.join(", "));
  });

  await check("reserveRoom: 목 15:00~16:00은 거절 + 같은 날 빈 시간 제안 (1시간 들어가는 곳 먼저)", () => {
    const r = planReserve(snap, leader, { day: "목", start: "15:00", end: "16:00" });
    assert.equal(r.ok, false);
    assert.ok(r.reason?.includes("장하늘"));
    assert.ok(r.suggestions?.length);
    assert.ok(!r.suggestions!.includes("목 15:00~15:30") || r.suggestions!.indexOf("목 15:00~15:30") > 0);
    console.log("     거절:", r.reason);
    console.log("     제안:", r.suggestions!.slice(0, 3).join(" / "));
    const p = proposeReserve(snap, leader, { day: "목", start: "15:00", end: "16:00" });
    assert.ok("ok" in p && p.ok === false);
  });

  await check("reserveRoom: 목 15:00~15:30은 카드 (칸 1개, 예약자 = 본인)", () => {
    const p = proposeReserve(snap, leader, { day: "목", start: "15:00", end: "15:30" });
    assert.ok(!("ok" in p), "카드가 나와야 함");
    if ("ok" in p) return;
    assert.equal(p.question, `목요일 15:00~15:30 ${josa(roomCat, "을/를")} 김가람 이름으로 예약할까요?`);
    assert.deepEqual(p.action.changedCells, [
      { category: roomCat, day: "목", time: "15:00", before: null, after: "김가람" },
    ]);
    const r = resolveProposal(snap, leader, { proposalId: p.id });
    assert.ok(!("error" in r) && r.writesCells && r.action.ok);
  });

  await check("reserveRoom 거절: 30분 단위 아님·끝이 앞섬·운영 시간 밖·지난 요일(월)·행사 칸(수 18:00)", () => {
    assert.equal(planReserve(snap, leader, { day: "목", start: "15:15" }).ok, false);
    assert.equal(planReserve(snap, leader, { day: "목", start: "16:00", end: "15:00" }).ok, false);
    assert.equal(planReserve(snap, leader, { day: "목", start: "21:00" }).ok, false);
    assert.equal(planReserve(snap, leader, { day: "월", start: "15:00" }).ok, false);
    const event = planReserve(snap, leader, { day: "수", start: "18:00" });
    assert.equal(event.ok, false);
  });

  await check("확인 후 기록: 목 15:00 칸 1개만, 그 사이 차면 쓰지 않음", async () => {
    const room = snap.room!;
    const roomRows: (string | null)[][] = [
      ["동방 순모임 타임테이블", null, null, null, null, null, room.label],
      ["", ...room.days],
      ...room.times.map((t, i) => [t, ...room.cells[i]]),
    ];
    const roomWrites: string[] = [];
    const roomFake = {
      spreadsheets: {
        get: async () => ({ data: { sheets: [{ properties: { title: "시트1" } }] } }),
        values: {
          get: async ({ range }: { range: string }) => ({
            data: { values: range.includes("알림함") ? [["id", "받는사람"]] : roomRows },
          }),
          batchUpdate: async (req: { requestBody: { data: { range: string }[] } }) => {
            roomWrites.push(...req.requestBody.data.map((d) => d.range));
            return { data: {} };
          },
          append: async () => ({ data: {} }),
        },
      },
    } as unknown as sheets_v4.Sheets;
    const s = structuredClone(snap);
    s.room!.sheet.sheetId = "room";
    const a = planReserve(s, leader, { day: "목", start: "15:00", end: "15:30" });
    const done = await executeAction(roomFake, s, a, { systemSpreadsheetId: "system" });
    assert.ok(done.ok, done.reason);
    assert.deepEqual(roomWrites, ["'시트1'!E15"]); // 목 = E열, 15:00 = 15행
    // 그 사이 다른 사람이 15:00을 채움 → 쓰지 않음
    roomWrites.length = 0;
    roomRows[2 + room.times.indexOf("15:00")][1 + room.days.indexOf("목")] = "황보람";
    const again = await executeAction(roomFake, s, a, { systemSpreadsheetId: "system" });
    assert.equal(again.ok, false);
    assert.equal(roomWrites.length, 0);
  });

  console.log(`\n${passed}개 통과`);
}

main().catch((e) => {
  console.error("\n✗ 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
});
