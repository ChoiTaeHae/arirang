/**
 * 시연용 가짜 스냅샷 — seed/*.xlsx (data-schema v0.4) 내용을 그대로 옮긴 것 (이름은 모두 가상)
 *
 * - NEXT_PUBLIC_USE_MOCK=1 이면 화면이 이 값을 씀 (lib/snapshot.ts 의 getClubSnapshot)
 * - GET /api/sheets 결과의 "정답 예시" — npm run compare-snapshot 으로 진짜 시트와 비교
 * - seed 엑셀을 고치면 이 파일도 같이 고칠 것
 * - 찬양 배치 횟수(counts)는 시트의 COUNTIF 수식 결과를 손으로 계산해 넣음
 * - 아침묵상 counts 는 목록에 적힌 횟수 (read.ts 가 코드로 세는 것과 같은 규칙)
 */
import type {
  ClubSnapshot,
  DutyBoard,
  LinkedSheet,
  Member,
  RoomWeek,
  TimeString,
  Weekday,
} from "@/lib/types";

/* ---------------------------------------------- 0_아리랑_시스템.xlsx */

const members: Member[] = [
  { id: "m01", name: "김가람", permission: "임원", position: "대표" },
  { id: "m02", name: "이나래", permission: "임원", position: "총무" },
  { id: "m03", name: "박다솜", permission: "임원", position: "찬양팀장" },
  { id: "m04", name: "최라온", permission: "임원", position: "서기" },
  { id: "m05", name: "정마루", permission: "부원", position: null },
  { id: "m06", name: "강바다", permission: "부원", position: null },
  { id: "m07", name: "조새봄", permission: "부원", position: null },
  { id: "m08", name: "윤아라", permission: "부원", position: null },
  { id: "m09", name: "장하늘", permission: "부원", position: null },
  { id: "m10", name: "임해솔", permission: "부원", position: null },
  { id: "m11", name: "한별빛", permission: "부원", position: null },
  { id: "m12", name: "오은솔", permission: "부원", position: null },
  { id: "m13", name: "서도담", permission: "부원", position: null },
  { id: "m14", name: "신미르", permission: "부원", position: null },
  { id: "m15", name: "권한결", permission: "부원", position: null },
  { id: "m16", name: "황보람", permission: "부원", position: null },
];

// 시트ID는 seed 에서 비어 있음 (구글 드라이브에 올린 뒤 채움). `탭` 열은 비어 있음 = 첫 탭 (tab 없음)
const praiseSheet: LinkedSheet = {
  name: "찬양팀 섬김",
  kind: "배치표",
  mode: "대표 선택",
  sheetId: "",
  category: "찬양",
};
const morningSheet: LinkedSheet = {
  name: "아침묵상 섬김",
  kind: "날짜목록",
  mode: "당사자 교환",
  sheetId: "",
  category: "아침묵상",
};
const roomSheet: LinkedSheet = {
  name: "동방 타임테이블",
  kind: "타임테이블",
  mode: "빈칸 예약",
  sheetId: "",
  category: "동방",
};

/* ------------------------------------------------ 1_찬양팀_섬김.xlsx */

const T = true;
const F = false;

const praiseBoard: DutyBoard = {
  sheet: praiseSheet,
  dates: ["2026-11-24", "2026-12-01", "2026-12-08", "2026-12-15"],
  slots: [
    { role: "인도자", seq: null, assignees: ["박다솜", "장하늘", "박다솜", null] },
    { role: "키보드", seq: null, assignees: ["조새봄", "임해솔", "조새봄", null] },
    { role: "일렉", seq: null, assignees: ["정마루", "정마루", "정마루", null] },
    { role: "어쿠스틱기타", seq: null, assignees: ["신미르", "권한결", "신미르", null] },
    { role: "베이스", seq: null, assignees: ["황보람", "황보람", "황보람", null] },
    { role: "드럼", seq: null, assignees: ["이나래", "김가람", "김가람", null] },
    { role: "싱어", seq: 1, assignees: ["윤아라", "강바다", "한별빛", null] },
    { role: "싱어", seq: 2, assignees: ["한별빛", "서도담", "서도담", null] },
    { role: "싱어", seq: 3, assignees: ["강바다", "윤아라", "윤아라", null] },
  ],
  applications: [
    { role: "인도자", name: "박다솜", available: [T, T, T, T] },
    { role: "인도자", name: "장하늘", available: [F, T, T, F] },
    { role: "싱어", name: "장하늘", available: [T, T, T, T] },
    { role: "싱어", name: "윤아라", available: [T, T, T, T] },
    { role: "싱어", name: "한별빛", available: [T, F, T, T] },
    { role: "싱어", name: "오은솔", available: [T, T, T, F] },
    { role: "싱어", name: "서도담", available: [F, T, T, T] },
    { role: "싱어", name: "강바다", available: [T, T, F, T] },
    { role: "키보드", name: "조새봄", available: [T, T, T, T] },
    { role: "키보드", name: "임해솔", available: [F, T, F, T] },
    { role: "일렉", name: "정마루", available: [T, T, T, T] },
    { role: "어쿠스틱기타", name: "신미르", available: [T, F, T, T] },
    { role: "어쿠스틱기타", name: "권한결", available: [T, T, T, F] },
    { role: "베이스", name: "황보람", available: [T, T, T, T] },
    { role: "드럼", name: "이나래", available: [T, T, F, T] },
    { role: "드럼", name: "김가람", available: [F, T, T, T] },
  ],
  counts: {
    강바다: 2,
    권한결: 1,
    김가람: 2,
    박다솜: 2,
    서도담: 2,
    신미르: 2,
    오은솔: 0,
    윤아라: 3,
    이나래: 1,
    임해솔: 1,
    장하늘: 1,
    정마루: 3,
    조새봄: 2,
    한별빛: 2,
    황보람: 3,
  },
};

/* ---------------------------------------------- 2_아침묵상_섬김.xlsx */

/** 날짜목록형: [날짜, 담당자] — 시트 위에서부터 (11/2~12/17, 월~목) */
const MORNING_LIST: [string, string][] = [
  ["2026-11-02", "최라온"],
  ["2026-11-03", "이나래"],
  ["2026-11-04", "강바다"],
  ["2026-11-05", "권한결"],
  ["2026-11-09", "임해솔"],
  ["2026-11-10", "한별빛"],
  ["2026-11-11", "오은솔"],
  ["2026-11-12", "서도담"],
  ["2026-11-16", "윤아라"],
  ["2026-11-17", "신미르"],
  ["2026-11-18", "최라온"],
  ["2026-11-19", "이나래"],
  ["2026-11-23", "강바다"],
  ["2026-11-24", "권한결"],
  ["2026-11-25", "임해솔"],
  ["2026-11-26", "한별빛"],
  ["2026-12-01", "오은솔"],
  ["2026-12-02", "서도담"],
  ["2026-12-03", "윤아라"],
  ["2026-12-07", "신미르"],
  ["2026-12-08", "서도담"],
  ["2026-12-09", "최라온"],
  ["2026-12-10", "강바다"],
  ["2026-12-14", "권한결"],
  ["2026-12-15", "이나래"],
  ["2026-12-16", "임해솔"],
  ["2026-12-17", "한별빛"],
];

const morningBoard: DutyBoard = {
  sheet: morningSheet,
  dates: MORNING_LIST.map(([date]) => date),
  slots: [{ role: "담당", seq: null, assignees: MORNING_LIST.map(([, name]) => name) }],
  applications: [],
  counts: {
    최라온: 3,
    이나래: 3,
    강바다: 3,
    권한결: 3,
    임해솔: 3,
    한별빛: 3,
    오은솔: 2,
    서도담: 3,
    윤아라: 2,
    신미르: 2,
  },
};

/* ------------------------------- 3_동방_타임테이블.xlsx · 시트1 (G1 = 12월 2주차) */

const ROOM_DAYS: Weekday[] = ["월", "화", "수", "목", "금"];

/** 09:00 ~ 20:00, 30분 단위 (23칸) */
const ROOM_TIMES: TimeString[] = Array.from({ length: 23 }, (_, i) => {
  const minutes = 9 * 60 + i * 30;
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
});

/** 시트에 적힌 칸만: [요일, 시각, 이름 또는 행사명] */
const ROOM_FILLED: [Weekday, TimeString, string][] = [
  ["수", "10:00", "이나래"],
  ["월", "12:00", "김가람"],
  ["월", "12:30", "김가람"],
  ["금", "13:00", "최라온"],
  ["금", "13:30", "최라온"],
  ["목", "15:30", "장하늘"],
  ["목", "16:00", "장하늘"],
  ["화", "18:00", "박다솜"],
  ["화", "18:30", "박다솜"],
  ["화", "19:00", "박다솜"],
  ["수", "18:00", "기도회"],
  ["수", "18:30", "기도회"],
];

const roomWeek: RoomWeek = {
  sheet: roomSheet,
  label: "12월 2주차",
  days: ROOM_DAYS,
  times: ROOM_TIMES,
  cells: ROOM_TIMES.map((time) =>
    ROOM_DAYS.map(
      (day) => ROOM_FILLED.find(([d, t]) => d === day && t === time)?.[2] ?? null,
    ),
  ),
};

/* ---------------------------------------------------------------- 스냅샷 */

export const mockSnapshot: ClubSnapshot = {
  settings: {
    clubName: "빛소리",
    currentWeek: "12월 2주차",
    demoDate: "2026-12-08",
    // 설정 `새시트파일` — 시트 ID 처럼 mock 은 일부러 비움 (가짜 모드 시트 생성은 sessionStorage, lib/mock/sheets.ts)
    newSheetFileId: "",
  },
  members,
  boards: [praiseBoard, morningBoard],
  room: roomWeek,
  docs: [
    {
      title: "입회원서",
      url: "https://example.com/arirang/join-form",
      kind: "서류",
      description: "신입 부원 입회 신청서 (구글폼)",
    },
    {
      title: "동아리 회칙",
      url: "https://example.com/arirang/rules",
      kind: "서류",
      description: "2026년 개정 회칙",
    },
    {
      title: "회비 납부 안내",
      url: "https://example.com/arirang/fee",
      kind: "공지",
      description: "학기 회비 금액과 납부 방법",
    },
    {
      title: "찬양팀 섬김 시트",
      url: "",
      kind: "시트",
      description: "찬양팀 신청·배치표",
    },
    {
      title: "동방 타임테이블",
      url: "",
      kind: "시트",
      description: "동아리방 순모임 예약표",
    },
  ],
  // seed 알림함은 머리글만 있음. 알림함 화면 시연용으로 1건만 넣어 둠
  // (같은 사람·같은 날 여러 역할은 알림 1건으로 묶는다 — createNotifications 규칙)
  notifications: [
    {
      id: "mock-n-seodoam-2026-12-08",
      to: "서도담",
      content: "서도담님, 12/8(화) 아침묵상과 찬양 싱어 2를 맡아 주세요.",
      category: "아침묵상",
      date: "2026-12-08",
      createdAt: "2026-12-05T20:00:00+09:00",
      read: false,
      requestId: null,
    },
  ],
  // seed 교환요청 탭은 머리글만 있음. 가짜 모드에서 요청하면 lib/mock/swaps.ts 가 채움
  swaps: [],
  fetchedAt: "2026-12-08T09:00:00+09:00",
};
