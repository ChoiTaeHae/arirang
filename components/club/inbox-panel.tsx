import type { DateString, Notification } from "@/lib/types";
import { formatShortDate } from "@/lib/date";
import { cn } from "@/lib/utils";

interface InboxPanelProps {
  /** 로그인한 사람에게 온 알림만 (거르는 건 부모가 함) */
  notifications: Notification[];
  /**
   * 굵게 보여 줄 알림 = 이번에 알림함을 열 때 읽지 않았던 것.
   * 열자마자 읽음으로 바뀌므로 `read` 대신 이 목록으로 표시한다.
   */
  unreadIds: ReadonlySet<string>;
}

/**
 * 알림함 — DESIGN.md 6장 Category: 담당 날짜별 묶음, 항목엔 카테고리 태그 없음.
 * 같은 날 여러 역할(예: 아침묵상 인도 + 찬양 싱어)은 알림 1건으로 묶여 오므로 날짜로 모은다.
 */
export function InboxPanel({ notifications, unreadIds }: InboxPanelProps) {
  const groups = groupByDate(notifications);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <h2 className="text-[17px] leading-6 font-bold text-ink">알림함</h2>

      {groups.length === 0 ? (
        <p className="mt-4 text-[15px] leading-[23px] text-ink-secondary">
          아직 받은 알림이 없어요.
        </p>
      ) : (
        <div className="mt-5 space-y-6">
          {groups.map(({ date, items }) => (
            <section key={date} aria-labelledby={`inbox-${date}`}>
              <h3
                id={`inbox-${date}`}
                className="pb-2 text-[13px] leading-[18px] font-[650] whitespace-nowrap text-ink-muted"
              >
                {formatShortDate(date)}
              </h3>
              <ul className="divide-y divide-line overflow-hidden rounded-lg bg-canvas shadow-card">
                {items.map((n) => {
                  const unread = unreadIds.has(n.id);
                  return (
                    <li key={n.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
                      <p
                        className={cn(
                          "min-w-0 text-[15px] leading-[23px] text-ink",
                          unread ? "font-[650]" : "font-[450]",
                        )}
                      >
                        {unread && <span className="sr-only">새 알림: </span>}
                        {n.content}
                      </p>
                      <time
                        dateTime={n.createdAt}
                        className="shrink-0 pt-0.5 text-[13px] leading-[18px] whitespace-nowrap text-ink-muted"
                      >
                        {formatSentAt(n.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/** 담당 날짜가 가까운 미래·최근 순으로 보이도록 날짜 내림차순, 묶음 안은 최근에 보낸 순 */
function groupByDate(notifications: Notification[]) {
  const map = new Map<DateString, Notification[]>();
  for (const n of notifications) {
    const list = map.get(n.date) ?? [];
    list.push(n);
    map.set(n.date, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({
      date,
      // createdAt 은 "+09:00" / "Z" 가 섞일 수 있어 문자열이 아니라 시각으로 비교
      items: items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    }));
}

/** ISO → "12/5 20:00" */
function formatSentAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
