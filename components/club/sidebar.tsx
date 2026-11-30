import type { ReactNode } from "react";
import Link from "next/link";
import { Bell, ChevronsUpDown, FolderOpen, House, Search } from "lucide-react";
import type { ClubSnapshot, Member } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 오른쪽 패널에 무엇을 보여 줄지 */
export type ClubView = "home" | "inbox" | "docs";

interface SidebarProps {
  snapshot: ClubSnapshot;
  me: Member | undefined;
  view: ClubView;
  onViewChange: (view: ClubView) => void;
}

/** DESIGN.md 5장: 동아리 전환 → 검색 → 홈·알림함·문서함 → 연결된 시트 → 내 이름·권한 */
export function Sidebar({ snapshot, me, view, onViewChange }: SidebarProps) {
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
            <NavItem
              icon={<House className="size-4" aria-hidden />}
              label="홈"
              selected={view === "home"}
              onClick={() => onViewChange("home")}
            />
            <NavItem
              icon={<Bell className="size-4" aria-hidden />}
              label="알림함"
              selected={view === "inbox"}
              onClick={() => onViewChange("inbox")}
              count={unread || undefined}
            />
            <NavItem
              icon={<FolderOpen className="size-4" aria-hidden />}
              label="문서함"
              selected={view === "docs"}
              onClick={() => onViewChange("docs")}
            />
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

      {/* 내 이름을 누르면 계정 선택 화면으로 (시연용 계정 바꾸기) */}
      <div className="shrink-0 border-t border-line px-3 py-3">
        <Link
          href="/"
          title="다른 계정으로 바꾸기"
          className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-hover"
        >
          {me ? (
            <span className="min-w-0">
              <span className="block text-[15px] font-[650] whitespace-nowrap text-ink">{me.name}</span>
              <span className="block text-[13px] leading-[18px] text-ink-muted">
                {me.position ? `${me.permission} · ${me.position}` : me.permission}
              </span>
            </span>
          ) : (
            <span className="text-[13px] leading-[18px] text-ink-muted">계정을 골라 주세요</span>
          )}
          <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <span className="sr-only">다른 계정으로 바꾸기</span>
        </Link>
      </div>
    </aside>
  );
}

function NavItem({
  icon,
  label,
  selected = false,
  count,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  selected?: boolean;
  count?: number;
  onClick?: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        onClick={onClick}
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
