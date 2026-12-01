/**
 * 아리랑 공용 타입 — 화면(시호) ↔ 백엔드·에이전트(태해) 계약
 *
 * - 시트 구조는 docs/data-schema.md v0.4 기준
 * - 이 파일을 바꿀 때는 상대에게 먼저 알리고 PR 설명에 변경 내용을 적는다 (CLAUDE.md 7장)
 * - 날짜는 모두 "YYYY-MM-DD", 시각은 "HH:mm", 생성시각은 ISO 문자열
 */

/* ------------------------------------------------------------------ 공통 열거값 */

export const PERMISSIONS = ["임원", "부원"] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * 시트 짧은 이름 = 연결된 시트 `관련` 열 값 (예: "찬양"). 고정 목록이 없다 — 연결된 시트에 적힌 값이 곧 목록.
 * 화면 탭 이름·알림함 `관련`·도구 인자(category)에 같은 값을 쓴다.
 * 시트를 종류로 구분할 때는 이 값이 아니라 LinkedSheet.kind 를 본다 (tasks.md 0장 4).
 */
export type Category = string;

/** 연결된 시트 `종류` → 어떤 파서로 읽을지 */
export const SHEET_KINDS = ["배치표", "날짜목록", "타임테이블"] as const;
export type SheetKind = (typeof SHEET_KINDS)[number];

/** 연결된 시트 `변경 방식` → 어떤 규칙으로 고칠지 (보통 배치표=대표 선택, 날짜목록=당사자 교환, 타임테이블=빈칸 예약) */
export const CHANGE_MODES = ["대표 선택", "당사자 교환", "빈칸 예약"] as const;
export type ChangeMode = (typeof CHANGE_MODES)[number];

export const DOC_KINDS = ["서류", "시트", "공지"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const WEEKDAYS = ["월", "화", "수", "목", "금"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "2026-12-08" */
export type DateString = string;
/** "15:30" */
export type TimeString = string;

/* --------------------------------------------------------- 아리랑 시스템 시트 */

/** 탭 `부원` */
export interface Member {
  id: string; // "m01"
  name: string; // 시트 셀에 적히는 이름과 동일
  permission: Permission;
  position: string | null; // "대표" | "총무" | … | null
}

/** 탭 `연결된 시트` */
export interface LinkedSheet {
  name: string; // "찬양팀 섬김" — 시트 전체 이름 (패널 제목). 탭 이름은 category
  kind: SheetKind;
  mode: ChangeMode; // 변경 방식
  sheetId: string;
  category: Category;
  /**
   * 읽고 쓸 탭 이름 (연결된 시트 `탭` 열). 없으면 파일의 첫 탭 (배치표형은 `신청`·`배치표` 탭 고정이라 쓰지 않음).
   * 시트 생성(createSheet)으로 만든 시트는 `새시트파일` 한 파일에 탭으로 들어가므로 여기에 탭 이름이 있다 (12/1 T7)
   */
  tab?: string;
}

/** 탭 `문서함` */
export interface ClubDoc {
  title: string;
  url: string;
  kind: DocKind;
  description: string;
}

/** 탭 `알림함` */
export interface Notification {
  id: string;
  to: string; // 받는 사람 이름 (Member.name)
  content: string; // AI가 작성한 알림 문구
  category: Category;
  date: DateString; // 담당 날짜
  createdAt: string; // ISO
  read: boolean;
  /** 교환 요청 알림이면 `교환요청` 탭의 id → 화면이 수락·거절 버튼을 그림. 일반 알림은 없음 (11/30 T4) */
  requestId?: string | null;
}

/** 탭 `교환요청`의 상태 (tasks.md 3.5) */
export const SWAP_STATUSES = ["대기", "완료", "거절", "만료", "취소"] as const;
export type SwapStatus = (typeof SWAP_STATUSES)[number];

/** 탭 `교환요청` 한 줄 — 날짜목록형(당사자 교환) 시트에서 두 사람이 날짜를 맞바꾸자는 요청 (11/30 T4) */
export interface SwapRequest {
  id: string; // "s-…"
  sheet: Category; // 연결된 시트 `관련` (예: "아침묵상")
  from: string; // 요청자 (못 하게 된 사람)
  fromDate: DateString;
  to: string; // 상대 (요청자가 고른 날짜의 담당자)
  toDate: DateString;
  status: SwapStatus;
  createdAt: string; // ISO
  decidedAt: string | null; // 수락·거절·만료된 시각
}

/** 탭 `설정` */
export interface ClubSettings {
  clubName: string; // "빛소리"
  /** "12월 2주차" — v0.4부터 설정 탭이 아니라 동방 타임테이블 G1에서 채움 (= RoomWeek.label). 없으면 "" */
  currentWeek: string;
  /** "이번 주" 계산 기준일. 없으면 오늘 날짜 */
  demoDate: DateString | null;
  /** 시트 생성(createSheet)이 새 탭을 추가할 파일 ID (설정 `새시트파일`). 없으면 시트 생성 불가 (12/1 T7) */
  newSheetFileId?: string;
}

/* ----------------------------- 배치표형(찬양) · 날짜목록형(아침묵상) 시트 */

/** 탭 `신청`의 한 줄. available[i]는 dates[i]에 대응 */
export interface DutyApplication {
  role: string; // "싱어"
  name: string;
  available: boolean[];
}

/** 탭 `배치표`의 한 자리(행). assignees[i]는 dates[i]에 대응, null = 미배치 */
export interface DutySlot {
  role: string; // "싱어"
  seq: number | null; // 싱어 1/2/3, 기도 1/2 … 단일 자리는 null
  assignees: (string | null)[];
}

/**
 * 배치표형과 날짜목록형을 같은 모양으로 표현한다 (sheet.kind 로 구분).
 * 날짜목록형: slots = [{ role: "담당", seq: null }], dates = 목록의 날짜 전부, applications = [],
 *            counts = 목록에 적힌 사람별 횟수(코드가 계산)
 */
export interface DutyBoard {
  sheet: LinkedSheet;
  dates: DateString[];
  slots: DutySlot[];
  applications: DutyApplication[];
  /** 배치 횟수 (배치표 하단 표, 시트 수식 값 그대로) */
  counts: Record<string, number>;
}

/* ------------------------------------------------ 타임테이블형 시트 (동방) */

export interface RoomWeek {
  sheet: LinkedSheet;
  label: string; // G1 주차 라벨 "12월 2주차"
  days: Weekday[]; // 월~금
  times: TimeString[]; // "09:00" ~ "20:00" (30분 단위)
  /** cells[timeIndex][dayIndex] = 예약자 이름 또는 행사명("기도회") | null */
  cells: (string | null)[][];
}

/* ------------------------------------------------------------ 화면용 응답 */

/** GET /api/sheets — 화면이 5초마다 polling 하는 전체 스냅샷 */
export interface ClubSnapshot {
  settings: ClubSettings;
  members: Member[];
  boards: DutyBoard[]; // 배치표·날짜목록 시트 (연결된 시트 순서)
  room: RoomWeek | null; // 동방 타임테이블 (첫 탭)
  docs: ClubDoc[];
  notifications: Notification[];
  /** 시스템 시트 `교환요청` 탭 (시트에 적힌 그대로, 만료 처리는 서버가 채팅·수락 때 함). 탭이 없으면 [] (11/30 S4) */
  swaps: SwapRequest[];
  fetchedAt: string; // ISO
}

/** 시연용 로그인: 부원 탭에서 한 명을 골라 들어감 (localStorage 보관) */
export interface DemoSession {
  memberId: string;
  name: string;
  permission: Permission;
}

/* -------------------------------------------------- 에이전트 실행 결과 */

/** 시트에서 바뀐 칸 — 화면이 해당 칸을 잠깐 강조 표시하는 데 사용 */
export interface ChangedCell {
  category: Category;
  date?: DateString; // 배치표
  role?: string; // 배치표
  seq?: number | null; // 배치표
  day?: Weekday; // 타임테이블
  time?: TimeString; // 타임테이블
  before: string | null;
  after: string | null;
}

export type AgentActionType =
  | "assign" // ④ 배치 변경 / 자동 배치
  | "notify" // ③ 알림 생성
  | "swap" // ④' 교환 요청·수락 (날짜목록형)
  | "createSheet" // ⑧ 날짜목록형 시트 생성
  | "reserve" // ② 동방 예약
  | "findDoc" // ⑥ 문서 조회
  | "closeRound" // ⑤ 회차 마감
  | "transferRole"; // ⑦ 임원 교체

/**
 * 에이전트 도구 1회 실행 결과.
 * 도구의 반환값(tool result)을 이 형태로 맞추면 화면이 채팅 안에 결과 카드를 그리고 패널을 강조한다.
 */
export interface AgentAction {
  type: AgentActionType;
  ok: boolean;
  summary: string; // "12/8 찬양 싱어: 한별빛 → 오은솔"
  changedCells: ChangedCell[];
  notifications: Notification[]; // 이번 실행으로 생성된 알림
  /** 실패·거절 사유 (예: 예약 충돌) */
  reason?: string;
  /** 대안 제안 (예: 빈 시간대 "14:00~15:00") */
  suggestions?: string[];
  /** 문서 조회 결과 */
  docs?: ClubDoc[];
  /** 시트 생성(type "createSheet"): 제안 때는 미리보기, 실행 뒤에는 url 까지 채워짐 (12/1 T7) */
  newSheet?: NewSheet;
}

/** 시트 생성으로 만들 (또는 만든) 날짜목록형 시트 — 날짜마다 한 사람 */
export interface NewSheet {
  /** 연결된 시트에 추가될 한 줄 (kind 날짜목록, mode 당사자 교환, sheetId = 새시트파일, tab = 시트 이름) */
  sheet: LinkedSheet;
  /** 날짜 순서대로 (코드가 부원 순서대로 돌려 배치) */
  items: { date: DateString; name: string }[];
  /** 실행 뒤: 새 탭 주소 (…/edit#gid=탭). 제안 때·가짜 모드는 "" */
  url: string;
}

/* ------------------------------------------------------------ API 요청 */

/** POST /api/chat 요청 본문의 추가 필드 (messages는 AI SDK 형식) */
export interface ChatRequestExtra {
  actor: DemoSession; // 누가 요청했는지 (권한 확인·예약자 이름에 사용)
}

/** POST /api/reservations — 채팅 없이 화면에서 직접 예약할 때 (P1) */
export interface ReservationRequest {
  day: Weekday;
  start: TimeString; // "15:00"
  end: TimeString; // "16:00" (end 칸은 포함하지 않음)
  name: string;
}
