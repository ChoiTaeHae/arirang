import type { ReactNode } from "react";
import { Bell, ChevronsUpDown, FolderOpen, House, Search } from "lucide-react";
import type { ClubSnapshot, Member } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SidebarProps {
  snapshot: ClubSnapshot;
  me: Member | undefined;
}

/** DESIGN.md 5장: 동아리 전환 → 검색 → 홈·알림함·문서함 → 연결된 시트 → 내 이름·권한 */
export function Sidebar({ snapshot, me }: SidebarProps) {
  const unread = snapshot.notifications.filter((n) => !n.read && n.to === me?.name).length;
  const sheets = [...snapshot.boards.map((b) => b.sheet), ...(snapshot.room ? [snapshot.room.sheet] : [])];

  return (
    <aside className="hidden h-full w-[240px] shrink-0 flex-col border-r border-line bg-sidebar-bg md:flex">
      {/* 위쪽 메뉴만 넘치면 스크롤, 아래 내 이름·권한은 항상 보임 */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <div className="px-3 pt-3">
          <button
            type="button"
            className="flex h-10 w-full items-center justify-between rounded-md px-2 text-[15px] font-[650] text-ink hover:bg-hover"
          >
            <span className="truncate">{snapshot.settings.clubName}</span>
            <ChevronsUpDown className="size-4 text-ink-muted" aria-hidden />
          </button>

          <label className="mt-2 flex h-9 items-center gap-2 rounded-md bg-canvas px-2.5 ring-1 ring-line-strong">
            <Search className="size-4 shrink-0 text-ink-muted" aria-hidden />
            <span className="sr-only">검색</span>
            <input
              type="search"
              placeholder="검색"
              className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
            />
          </label>
        </div>

        <nav aria-label="주 메뉴" className="mt-4 px-3">
          <ul className="flex flex-col gap-0.5">
            <NavItem icon={<House className="size-4" aria-hidden />} label="홈" selected />
            <NavItem
              icon={<Bell className="size-4" aria-hidden />}
              label="알림함"
              count={unread || undefined}
            />
            <NavItem icon={<FolderOpen className="size-4" aria-hidden />} label="문서함" />
          </ul>
        </nav>

        <div className="mt-6 px-3">
          <h2 className="px-2 pb-1.5 text-[13px] leading-[18px] font-[650] text-ink-muted">
            연결된 시트
          </h2>
          <ul className="flex flex-col gap-0.5">
            {sheets.map((sheet) => (
              <li
                key={sheet.name}
                className="flex h-9 items-center rounded-md px-2 text-sm whitespace-nowrap text-ink-secondary"
              >
                <span className="truncate">{sheet.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="shrink-0 border-t border-line px-5 py-4">
        {me ? (
          <>
            <p className="text-[15px] font-[650] whitespace-nowrap text-ink">{me.name}</p>
            <p className="text-[13px] leading-[18px] text-ink-muted">
              {me.position ? `${me.permission} · ${me.position}` : me.permission}
            </p>
          </>
        ) : (
          <p className="text-[13px] leading-[18px] text-ink-muted">로그인한 계정이 없어요</p>
        )}
      </div>
    </aside>
  );
}

function NavItem({
  icon,
  label,
  selected = false,
  count,
}: {
  icon: ReactNode;
  label: string;
  selected?: boolean;
  count?: number;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-sm whitespace-nowrap",
          selected ? "bg-hover font-[650] text-ink" : "text-ink-secondary hover:bg-hover",
        )}
      >
        <span className={selected ? "text-ink" : "text-ink-muted"}>{icon}</span>
        <span>{label}</span>
        {count !== undefined && (
          <span className="ml-auto text-[13px] font-[650] text-ink">{count}</span>
        )}
      </button>
    </li>
  );
}
