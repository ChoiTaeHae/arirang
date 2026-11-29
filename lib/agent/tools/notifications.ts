/**
 * 담당자 알림 만들기 (규칙 기반) — createNotifications
 *
 * - 같은 사람이 같은 날 여러 역할을 맡으면 알림 1건으로 묶는다 (docs/tasks.md 3.3)
 *   예: 12/8 서도담 = 아침묵상 인도 + 찬양 싱어 2 → 1건
 * - 묶은 알림의 category 는 하루 중 먼저 오는 역할 (CATEGORY_ORDER)
 * - 문구는 여기서 템플릿으로 먼저 만든다. /api/chat 에서 LLM이 다듬을 수 있지만
 *   날짜·역할·이름은 이 값 그대로 써야 한다.
 * - 시트에 쓰지 않는다. 알림함 기록은 lib/sheets/write.ts 의 appendNotifications.
 */
import type { Category, ClubSnapshot, DateString, Notification } from "@/lib/types";
import { parseDate } from "@/lib/date";
import { CATEGORY_ORDER, getDuties, roleLabel, type Duty } from "./duties";
import { joinAnd, josa } from "./korean";

const KO_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12-08" → "12/8(화)" */
export function formatNoticeDate(date: DateString): string {
  const d = parseDate(date);
  return `${d.getMonth() + 1}/${d.getDate()}(${KO_WEEKDAYS[d.getDay()]})`;
}

/**
 * 알림에 쓰는 역할 이름. 역할이 시트 이름과 겹치면 줄인다.
 * ("아침묵상" + "묵상 인도" → "아침묵상 인도", "찬양" + "싱어" 1 → "찬양 싱어 1")
 */
export function noticeRoleLabel(duty: Pick<Duty, "category" | "role" | "seq">): string {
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
  /** 그날 배치표에 역할이 없을 때 쓸 카테고리 (예: 동방 예약 알림) */
  category?: Category;
  /** 역할 대신 쓸 본문 (예: "목 15:00~15:30 동방 예약이 확정됐어요.") */
  body?: string;
}

let seq = 0;

function newId(to: string, date: DateString): string {
  seq = (seq + 1) % 1000;
  return `n-${date}-${to}-${Date.now().toString(36)}${seq}`;
}

/**
 * 알림 목록을 만든다. snapshot 은 **변경이 반영된 뒤**의 스냅샷이어야
 * 새 담당자의 그날 역할이 모두 들어간다 (planReassign 이 그렇게 넘김).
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
    const duties = getDuties(snapshot, { date: r.date, name: r.to });
    const when = formatNoticeDate(r.date);
    let content: string;
    if (r.body) content = `${r.to}님, ${when} ${r.body}`;
    else if (duties.length) content = `${r.to}님, ${when} ${josa(joinAnd(duties.map(noticeRoleLabel)), "을/를")} 맡아 주세요.`;
    else continue; // 맡은 역할도 본문도 없으면 보낼 내용이 없음
    if (r.notes.length) content += ` ${r.notes.join(" ")}`;

    const category =
      duties.map((d) => d.category).sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b))[0] ??
      r.category ??
      "찬양";

    out.push({
      id: newId(r.to, r.date),
      to: r.to,
      content,
      category,
      date: r.date,
      createdAt: now.toISOString(),
      read: false,
    });
  }
  return out;
}

/** 그 날짜에 배치된 모든 사람에게 보낼 알림 (③ "이번 주 담당자에게 알려줘") */
export function notificationsForDate(snapshot: ClubSnapshot, date: DateString, now?: Date): Notification[] {
  const names = [...new Set(getDuties(snapshot, { date }).map((d) => d.name))];
  return createNotifications(
    snapshot,
    names.map((to) => ({ to, date })),
    now,
  );
}
