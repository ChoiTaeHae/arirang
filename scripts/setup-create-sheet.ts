/**
 * 시트 생성(T7) 준비 — 진짜 시스템 시트에 한 번만 (12/1)
 *
 *   npx tsx --tsconfig tsconfig.json scripts/setup-create-sheet.ts          # 바꿀 것만 보여 줌
 *   npx tsx --tsconfig tsconfig.json scripts/setup-create-sheet.ts --yes    # 실제로 씀
 *
 * 1) `연결된 시트` 머리글의 첫 빈 칸(`관련` 뒤)에 `탭` 열 (이미 있으면 그대로). 기존 줄은 빈칸 = 첫 탭
 * 2) `설정`에 `새시트파일` 키 (값 = 아래 FILE_ID). 이미 같은 값이면 그대로
 * 먼저 서비스 계정이 새시트파일을 열 수 있는지 확인한다. 이미 반영돼 있으면 아무것도 쓰지 않는다.
 */
import { getSheetsClient, getSystemSpreadsheetId } from "@/lib/sheets/client";
import { columnLetter } from "@/lib/sheets/write";

process.loadEnvFile(".env.local");

/** 생성 시트가 들어갈 파일 (codev 소유, 서비스 계정 편집자) */
const FILE_ID = "1FQNkR4Tpcust4_XUb1LLFPu9xlhLyUjhTBcSWNyUsGM";

const LINKED = "연결된 시트";
const SETTINGS = "설정";
const a1Tab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const text = (v: unknown) => String(v ?? "").trim();

async function main() {
  const yes = process.argv.includes("--yes");
  const sheets = getSheetsClient();
  const systemId = getSystemSpreadsheetId();

  const file = await sheets.spreadsheets.get({ spreadsheetId: FILE_ID, fields: "properties.title,sheets.properties.title" });
  console.log(
    `새시트파일: '${file.data.properties?.title}' (탭: ${(file.data.sheets ?? []).map((s) => s.properties?.title).join(", ")})`,
  );

  const plans: { range: string; value: string; note: string }[] = [];

  // 1) 연결된 시트 `탭` 열
  const head = await sheets.spreadsheets.values.get({ spreadsheetId: systemId, range: `${a1Tab(LINKED)}!1:1` });
  const header = (head.data.values?.[0] ?? []).map(text);
  if (header.includes("탭")) console.log(`- ${LINKED}: '탭' 열이 이미 있어요 (${columnLetter(header.indexOf("탭"))}열).`);
  else {
    // 첫 빈 머리글 칸 (`관련` 뒤 F1. 그 오른쪽 G1 에는 안내 문구가 있음)
    const empty = header.findIndex((h) => h === "");
    const col = columnLetter(empty >= 0 ? empty : header.length);
    plans.push({ range: `${a1Tab(LINKED)}!${col}1`, value: "탭", note: `${LINKED} ${col}1 머리글 '탭'` });
  }

  // 2) 설정 `새시트파일`
  const rows = (
    await sheets.spreadsheets.values.get({ spreadsheetId: systemId, range: `${a1Tab(SETTINGS)}!A1:B50` })
  ).data.values ?? [];
  const keyRow = rows.findIndex((r) => text(r[0]) === "새시트파일");
  if (keyRow >= 0 && text(rows[keyRow][1]) === FILE_ID) console.log(`- ${SETTINGS}: '새시트파일'이 이미 같은 값이에요.`);
  else if (keyRow >= 0) {
    plans.push({ range: `${a1Tab(SETTINGS)}!B${keyRow + 1}`, value: FILE_ID, note: `${SETTINGS} B${keyRow + 1} 값 바꿈` });
  } else {
    const row = rows.length + 1;
    plans.push({ range: `${a1Tab(SETTINGS)}!A${row}`, value: "새시트파일", note: `${SETTINGS} A${row} 키` });
    plans.push({ range: `${a1Tab(SETTINGS)}!B${row}`, value: FILE_ID, note: `${SETTINGS} B${row} 값` });
    plans.push({
      range: `${a1Tab(SETTINGS)}!C${row}`,
      value: "시트 생성이 새 탭을 추가할 구글 시트 파일 ID (서비스 계정 편집자)",
      note: `${SETTINGS} C${row} 설명`,
    });
  }

  if (plans.length === 0) {
    console.log("\n이미 반영돼 있어요.");
    return;
  }
  for (const p of plans) console.log(`- ${p.note}: '${p.value}'`);
  if (!yes) {
    console.log("\n쓰지 않았어요. 실제로 쓰려면 --yes");
    return;
  }
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: systemId,
    requestBody: { valueInputOption: "RAW", data: plans.map((p) => ({ range: p.range, values: [[p.value]] })) },
  });
  console.log("\n썼어요. npm run compare-snapshot 으로 확인하세요.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
