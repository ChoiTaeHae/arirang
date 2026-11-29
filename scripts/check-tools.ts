/**
 * T2 완료 확인 — LLM 없이 도구 함수만 불러서 시연 시나리오가 나오는지 본다.
 *   npm run check:tools
 *
 * 입력은 가짜 스냅샷(lib/mock/snapshot.ts). 시트 쓰기는 가짜 시트 클라이언트로 칸 위치만 확인한다.
 */
import assert from "node:assert/strict";
import type { sheets_v4 } from "googleapis";
import { mockSnapshot } from "@/lib/mock/snapshot";
import {
  executeAction,
  findMember,
  findReplacement,
  getDuties,
  notificationsForDate,
  proposeReplacement,
} from "@/lib/agent/tools";
import { josa } from "@/lib/agent/tools/korean";
import { appendNotifications, writeDutyCell } from "@/lib/sheets/write";

const snap = structuredClone(mockSnapshot);
let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve(fn()).then(() => {
    passed += 1;
    console.log(`  ✓ ${name}`);
  });
}

async function main() {
  console.log("도구 함수 확인 (가짜 데이터)\n");

  await check("조사: 한별빛이 / 오은솔은 / 싱어로 / 싱어 1을", () => {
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

  await check("getDuties: 12/8 서도담 = 아침묵상 묵상 인도 + 찬양 싱어 2", () => {
    const d = getDuties(snap, { date: "2026-12-08", name: "서도담" });
    assert.deepEqual(
      d.map((x) => `${x.category}/${x.role}/${x.seq}`),
      ["아침묵상/묵상 인도/null", "찬양/싱어/2"],
    );
  });

  await check("findReplacement: 12/8 찬양 한별빛 → 1순위 오은솔(0회), 2순위 장하늘(1회)", () => {
    const r = findReplacement(snap, { category: "찬양", date: "2026-12-08", name: "한별빛" });
    assert.ok(r.ok);
    assert.deepEqual(
      r.candidates.map((c) => [c.name, c.count]),
      [
        ["오은솔", 0],
        ["장하늘", 1],
      ],
    );
    console.log("     과정:", r.steps.join(" / "));
  });

  await check("다른 사람 고르기: 오은솔 넘기면 장하늘, 둘 다 넘기면 거절", () => {
    const r = findReplacement(snap, { category: "찬양", date: "2026-12-08", name: "한별빛", exclude: ["오은솔"] });
    assert.ok(r.ok);
    assert.deepEqual(r.candidates.map((c) => c.name), ["장하늘"]);
    const none = proposeReplacement(snap, {
      category: "찬양",
      date: "2026-12-08",
      name: "한별빛",
      exclude: ["오은솔", "장하늘"],
    });
    assert.equal(none.ok, false);
  });

  await check("없는 자리는 거절: 12/8 찬양 오은솔", () => {
    const r = findReplacement(snap, { category: "찬양", date: "2026-12-08", name: "오은솔" });
    assert.equal(r.ok, false);
  });

  await check("proposeReplacement: 확인 카드 내용 + 바뀔 칸 + 알림 1건", () => {
    const p = proposeReplacement(snap, { category: "찬양", date: "2026-12-08", name: "한별빛" });
    assert.ok(p.ok);
    const { proposal } = p;
    assert.equal(proposal.question, "12/8 찬양 싱어 1을 오은솔로 바꿀까요?");
    assert.deepEqual(proposal.action.changedCells, [
      { category: "찬양", date: "2026-12-08", role: "싱어", seq: 1, before: "한별빛", after: "오은솔" },
    ]);
    assert.equal(proposal.action.notifications.length, 1);
    assert.equal(proposal.action.notifications[0].to, "오은솔");
    console.log("     질문:", proposal.question);
    console.log("     요약:", proposal.overview);
    console.log("     이유:", proposal.action.reason);
    console.log("     알림:", proposal.action.notifications[0].content);
  });

  await check("묶음 알림: 12/8 서도담 1건, 대표 카테고리 아침묵상", () => {
    const ns = notificationsForDate(snap, "2026-12-08").filter((n) => n.to === "서도담");
    assert.equal(ns.length, 1);
    assert.equal(ns[0].category, "아침묵상");
    assert.ok(ns[0].content.includes("아침묵상 인도") && ns[0].content.includes("찬양 싱어 2"));
    console.log("     알림:", ns[0].content);
  });

  // ---------------- 시트 쓰기: 가짜 클라이언트로 칸 위치 확인 (seed 배치표와 같은 모양)
  const board = snap.boards[0];
  const serial = (d: string) => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000;
  const dutyRows: (string | number)[][] = [
    ["빛소리 찬양팀 섬김 배치표"],
    [],
    ["안내문"],
    [],
    ["역할", "순번", ...board.dates.map(serial)],
    ...board.slots.map((s) => [s.role, s.seq ?? "", ...s.assignees.map((a) => a ?? "")]),
    ["이름", "배치 횟수"],
    ["강바다", 2],
  ];
  const writes: { range: string; values: unknown }[] = [];
  const fake = {
    spreadsheets: {
      values: {
        get: async ({ range }: { range: string }) => ({
          data: { values: range.includes("알림함") ? [["id", "받는사람", "내용", "관련", "날짜", "생성시각", "읽음"]] : dutyRows },
        }),
        update: async (req: { range: string; requestBody: { values: unknown } }) => {
          writes.push({ range: req.range, values: req.requestBody.values });
          return { data: {} };
        },
        append: async (req: { range: string; requestBody: { values: unknown } }) => {
          writes.push({ range: req.range, values: req.requestBody.values });
          return { data: { updates: { updatedRange: "'알림함'!A2:G2" } } };
        },
      },
    },
  } as unknown as sheets_v4.Sheets;

  await check("writeDutyCell: 12/8 싱어 1 = 배치표 E12 칸", async () => {
    const r = await writeDutyCell(fake, "praise", {
      date: "2026-12-08",
      role: "싱어",
      seq: 1,
      before: "한별빛",
      after: "오은솔",
    });
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.ranges, ["'배치표'!E12"]);
  });

  await check("writeDutyCell: 시트 값이 다르면 쓰지 않음", async () => {
    writes.length = 0;
    const r = await writeDutyCell(fake, "praise", {
      date: "2026-12-08",
      role: "싱어",
      seq: 1,
      before: "장하늘",
      after: "오은솔",
    });
    assert.equal(r.ok, false);
    assert.equal(writes.length, 0);
  });

  await check("appendNotifications: 머리글 순서대로 한 줄", async () => {
    writes.length = 0;
    const [n] = notificationsForDate(snap, "2026-12-08").filter((x) => x.to === "서도담");
    const r = await appendNotifications(fake, "system", [n]);
    assert.ok(r.ok);
    const row = (writes[0].values as unknown[][])[0];
    assert.deepEqual(row.slice(1, 5), ["서도담", n.content, "아침묵상", "2026-12-08"]);
    assert.equal(row[6], false);
  });

  await check("executeAction: 칸 쓰기 → 알림 추가", async () => {
    writes.length = 0;
    const s = structuredClone(snap);
    s.boards[0].sheet.sheetId = "praise";
    const p = proposeReplacement(s, { category: "찬양", date: "2026-12-08", name: "한별빛" });
    assert.ok(p.ok);
    const done = await executeAction(fake, s, p.proposal.action, { systemSpreadsheetId: "system" });
    assert.ok(done.ok, done.reason);
    assert.deepEqual(
      writes.map((w) => w.range),
      ["'배치표'!E12", "'알림함'!A1"],
    );
  });

  console.log(`\n${passed}개 통과`);
}

main().catch((e) => {
  console.error("\n✗ 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
});
