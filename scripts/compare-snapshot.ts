/**
 * 진짜 구글 시트에서 읽은 스냅샷과 가짜 데이터(lib/mock/snapshot.ts)를 비교한다.
 *
 *   npm run compare-snapshot
 *
 * - .env.local 의 서비스 계정·SPREADSHEET_ID 로 읽음
 * - fetchedAt 은 비교에서 뺌, IGNORE 에 적은 항목은 일부러 다른 것이라 표에서 뺌
 * - 다른 칸을 "경로 | 시트 | mock" 표(마크다운)로 출력. 같으면 "차이 없음"
 */
import { readClubSnapshot } from "@/lib/sheets/read";
import { mockSnapshot } from "@/lib/mock/snapshot";

process.loadEnvFile(".env.local");

type Diff = { path: string; sheet: unknown; mock: unknown };

const MISSING = Symbol("없음");

/** 일부러 다른 항목 (11/29 시호 결정). mock 쪽이 빈 값일 때만 무시 → mock에 값이 생기면 다시 비교됨 */
const IGNORE: { reason: string; match: (d: Diff) => boolean }[] = [
  {
    reason: "시트 ID — mock은 일부러 비움",
    match: (d) => /\.sheet\.sheetId$/.test(d.path) && d.mock === "",
  },
  {
    reason: "설정 새시트파일 — mock은 일부러 비움",
    match: (d) => d.path === "snapshot.settings.newSheetFileId" && d.mock === "",
  },
  {
    reason: "문서함 시트 링크 — mock은 일부러 비움",
    match: (d) => /^snapshot\.docs\[\d+\]\.url$/.test(d.path) && d.mock === "",
  },
  {
    reason: "알림함 — 시트는 비워 둠(시연 때 아리랑이 만듦), mock 1건은 예비 모드용",
    match: (d) => /^snapshot\.notifications(\[|$)/.test(d.path),
  },
  {
    reason: "교환요청 — 시트는 머리글만(시연 때 아리랑이 만듦), mock 은 비움",
    match: (d) => /^snapshot\.swaps\[/.test(d.path) && d.mock === MISSING,
  },
];

function diff(a: unknown, b: unknown, path: string, out: Diff[]): void {
  if (Object.is(a, b)) return;
  const bothObjects =
    typeof a === "object" && a !== null && typeof b === "object" && b !== null;
  if (!bothObjects || Array.isArray(a) !== Array.isArray(b)) {
    out.push({ path, sheet: a, mock: b });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      diff(i < a.length ? a[i] : MISSING, i < b.length ? b[i] : MISSING, `${path}[${i}]`, out);
    }
    return;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(ao), ...Object.keys(bo)])) {
    diff(key in ao ? ao[key] : MISSING, key in bo ? bo[key] : MISSING, `${path}.${key}`, out);
  }
}

function show(value: unknown): string {
  if (value === MISSING) return "(없음)";
  const text = JSON.stringify(value) ?? String(value);
  const short = text.length > 80 ? `${text.slice(0, 77)}...` : text;
  return short.replace(/\|/g, "\\|");
}

async function main() {
  const sheet = await readClubSnapshot();
  const { fetchedAt: _a, ...sheetRest } = sheet;
  const { fetchedAt: _b, ...mockRest } = mockSnapshot;
  void _a;
  void _b;

  const all: Diff[] = [];
  diff(sheetRest, mockRest, "snapshot", all);

  const ignored = new Map<string, number>();
  const diffs = all.filter((d) => {
    const rule = IGNORE.find((r) => r.match(d));
    if (rule) ignored.set(rule.reason, (ignored.get(rule.reason) ?? 0) + 1);
    return !rule;
  });

  if (ignored.size > 0) {
    console.log("무시한 항목 (일부러 다름)");
    for (const [reason, n] of ignored) console.log(`  - ${reason}: ${n}곳`);
    console.log();
  }

  if (diffs.length === 0) {
    console.log("차이 없음 — 시트에서 읽은 결과가 lib/mock/snapshot.ts 와 같아요 (fetchedAt 제외).");
  } else {
    console.log(`차이 ${diffs.length}곳 (fetchedAt 제외)\n`);
    console.log("| 경로 | 시트 | mock |");
    console.log("|---|---|---|");
    for (const d of diffs) console.log(`| \`${d.path}\` | ${show(d.sheet)} | ${show(d.mock)} |`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
