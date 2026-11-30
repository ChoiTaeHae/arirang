/**
 * 알림 만들기 (규칙 기반) — createNotifications / assignmentNotifications / requestApplications
 *
 * - 같은 사람이 같은 날 여러 시트·역할을 맡으면 알림 1건으로 묶는다 (tasks.md 3.4)
 *   예: 12/8 서도담 = 찬양 싱어 2 + 아침묵상 → 1건
 * - 묶은 알림의 `관련`(category)은 먼저 연결된 시트 하나, 문구에는 역할을 모두 적는다
 * - 문구는 여기서 템플릿으로 먼저 만든다. /api/chat 에서 LLM이 다듬을 수 있지만
 *   날짜·역할·이름은 이 값 그대로 써야 한다.
 * - 시트에 쓰지 않는다. 알림함 기록은 lib/sheets/write.ts 의 appendNotifications.
 */
import type { Category, ClubSnapshot, DateString, Notification } from "@/lib/types";
import { parseDate } from "@/lib/date";
import { boardOrder, findBoard, getDuties, isSingleSlot, roleLabel, type Duty } from "./duties";
import { joinAnd, josa } from "./korean";

const KO_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12-08" → "12/8(화)" */
export function formatNoticeDate(date: DateString): string {
  const d = parseDate(date);
  return `${d.getMonth() + 1}/${d.getDate()}(${KO_WEEKDAYS[d.getDay()]})`;
}

/**
 * 알림에 쓰는 역할 이름.
 * 자리가 하나뿐인 시트(날짜목록형)는 시트 이름만, 역할 첫 단어가 시트 이름에 들어 있으면 겹치지 않게 줄인다.
 * ("아침묵상" → "아침묵상", "찬양" + "싱어" 1 → "찬양 싱어 1")
 */
export function noticeRoleLabel(snapshot: ClubSnapshot, duty: Pick<Duty, "category" | "role" | "seq">): string {
  const board = findBoard(snapshot, duty.category);
  if (board && isSingleSlot(board)) return duty.category;
  const [first, ...rest] = duty.role.split(" ");
  if (rest.length && duty.category.includes(first)) {
    return `${duty.category} ${roleLabel(rest.join(" "), duty.seq)}`;
  }
  return `${duty.category} ${roleLabel(duty.role, duty.seq)}`;
}

export interface NotificationRequest {
  to: string;
  date: DateString;
  /** 문구 끝에 붙일 한 줄 — "한별빛 대신 들어가게 됐어요." */
  note?: string;
  /** 그날 배치가 없을 때 쓸 `관련` (예: 신청 받기 알림) */
  category?: Category;
  /** 역할 대신 쓸 본문 (예: "찬양팀 섬김 신청 탭에 가능한 날짜를 체크해 주세요.") */
  body?: string;
}

let seq = 0;

function newId(to: string, date: DateString): string {
  seq = (seq + 1) % 1000;
  return `n-${date}-${to}-${Date.now().toString(36)}${seq}`;
}

/**
 * 알림 목록을 만든다. snapshot 은 **변경이 반영된 뒤**의 스냅샷이어야
 * 새 담당자의 그날 역할이 모두 들어간다 (assignDuty 가 그렇게 넘김).
 */
export function createNotifications(
  snapshot: ClubSnapshot,
  requests: NotificationRequest[],
  now: Date = new Date(),
): Notification[] {
  // 같은 사람·같은 날 요청은 하나로 합치기
  const merged = new Map<string, NotificationRequest & { notes: string[] }>();
  for (const r of requests) {
    const key = `${r.to}|${r.date}`;
    const prev = merged.get(key);
    if (prev) {
      if (r.note) prev.notes.push(r.note);
      prev.body ??= r.body;
      prev.category ??= r.category;
    } else {
      merged.set(key, { ...r, notes: r.note ? [r.note] : [] });
    }
  }

  const out: Notification[] = [];
  for (const r of merged.values()) {
    const when = formatNoticeDate(r.date);
    // 본문이 따로 있으면(신청 받기 등) 그날 배치와 섞지 않는다
    const duties = r.body ? [] : getDuties(snapshot, { date: r.date, name: r.to });
    let content: string;
    if (r.body) content = `${r.to}님, ${r.body}`;
    else if (duties.length) {
      const labels = [...new Set(duties.map((d) => noticeRoleLabel(snapshot, d)))];
      content = `${r.to}님, ${when} ${josa(joinAnd(labels), "을/를")} 맡아 주세요.`;
    } else continue; // 맡은 역할도 본문도 없으면 보낼 내용이 없음
    if (r.notes.length) content += ` ${r.notes.join(" ")}`;

    const category =
      duties
        .map((d) => d.category)
        .sort((a, b) => boardOrder(snapshot, a) - boardOrder(snapshot, b))[0] ??
      r.category ??
      snapshot.boards[0]?.sheet.category ??
      "";

    out.push({
      id: newId(r.to, r.date),
      to: r.to,
      content,
      category: category as Category,
      date: r.date,
      createdAt: now.toISOString(),
      read: false,
    });
  }
  return out;
}

/** 배치 알림: 그 날짜에 배치된 모든 사람에게 (같은 날 여러 시트는 1건) — "12/8 배치 알림 보내줘" */
export function assignmentNotifications(
  snapshot: ClubSnapshot,
  date: DateString,
  options: { category?: Category; now?: Date } = {},
): Notification[] {
  // 특정 시트만 요청해도, 그 사람의 같은 날 다른 시트 역할까지 묶어서 1건으로 보낸다
  const names = [...new Set(getDuties(snapshot, { date, category: options.category }).map((d) => d.name))];
  return createNotifications(
    snapshot,
    names.map((to) => ({ to, date })),
    options.now,
  );
}

/** 예전 이름 (check 스크립트 호환) */
export const notificationsForDate = (snapshot: ClubSnapshot, date: DateString, now?: Date) =>
  assignmentNotifications(snapshot, date, { now });

export type ApplicationsResult =
  | { ok: true; notifications: Notification[]; recipients: string[] }
  | { ok: false; reason: string };

/**
 * 신청 받기 알림 — "12/15 찬양 신청 받아줘"
 * 받는 사람 = 그 시트 `신청` 탭에 이름이 있는 사람 전원 (1명 1건).
 */
export function requestApplications(
  snapshot: ClubSnapshot,
  input: { category: Category; date?: DateString; deadline?: string },
  now?: Date,
): ApplicationsResult {
  const board = findBoard(snapshot, input.category);
  if (!board) return { ok: false, reason: `${input.category} 시트가 연결되어 있지 않아요.` };
  if (board.applications.length === 0) {
    return { ok: false, reason: `${input.category} 시트에는 신청 탭이 없어요.` };
  }

  const recipients = [...new Set(board.applications.map((a) => a.name))];
  const date = input.date ?? snapshot.settings.demoDate ?? new Date().toISOString().slice(0, 10);
  const when = input.date ? `${formatNoticeDate(input.date)} ` : "";
  const until = input.deadline ? ` (마감 ${input.deadline})` : "";
  const body = `${board.sheet.name} ${when}신청 받아요. 신청 탭에 가능한 역할과 날짜를 체크해 주세요${until}.`;

  return {
    ok: true,
    recipients,
    notifications: createNotifications(
      snapshot,
      recipients.map((to) => ({ to, date, category: input.category, body })),
      now,
    ),
  };
}
