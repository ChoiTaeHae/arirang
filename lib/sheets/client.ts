/**
 * Google Sheets 클라이언트 — 서비스 계정 인증 (서버 전용)
 *
 * - .env.local 의 GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY 를 씀
 * - 브라우저 번들에 들어가면 비밀키가 새므로 화면 컴포넌트에서 import 하지 않는다
 */
import { google, type sheets_v4 } from "googleapis";

if (typeof window !== "undefined") {
  throw new Error("lib/sheets/client.ts 는 서버에서만 쓸 수 있어요.");
}

const SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];

let cached: sheets_v4.Sheets | null = null;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`환경변수 ${name} 이(가) 비어 있어요 (.env.local 확인).`);
  return value;
}

/** 서비스 계정으로 인증된 Sheets API 클라이언트 (한 번 만들어 재사용) */
export function getSheetsClient(): sheets_v4.Sheets {
  if (cached) return cached;
  const auth = new google.auth.JWT({
    email: requireEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    // .env 에는 한 줄로 들어 있으므로 "\n" 글자를 실제 줄바꿈으로 바꾼다
    key: requireEnv("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    scopes: SCOPES,
  });
  cached = google.sheets({ version: "v4", auth });
  return cached;
}

/** 아리랑 시스템 시트 ID */
export function getSystemSpreadsheetId(): string {
  return requireEnv("SPREADSHEET_ID");
}
