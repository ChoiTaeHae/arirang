/**
 * 시트 패널 스크롤 상자 안에서만 움직이기.
 *
 * scrollIntoView 는 조상 스크롤 영역(바깥 화면 포함)까지 모두 움직여서 화면 전체가 위로 밀린다.
 * 그래서 시트 패널(tabpanel, `data-scroll-panel`) 하나만 scrollTo 로 옮긴다.
 */

export const SCROLL_PANEL_ATTR = "data-scroll-panel";

/** el 을 감싼 시트 패널 스크롤 상자 */
export function scrollPanelOf(el: Element): HTMLElement | null {
  return el.closest<HTMLElement>(`[${SCROLL_PANEL_ATTR}]`);
}

interface ScrollOptions {
  /** start = el 위쪽을 상자 위에서 margin 만큼 아래에 / nearest = 이미 보이면 그대로, 아니면 가까운 쪽으로 */
  block: "start" | "nearest";
  margin?: number;
  smooth?: boolean;
}

/** el 이 보이게 시트 패널 상자만 세로·가로로 스크롤 */
export function scrollWithinPanel(el: Element, { block, margin = 0, smooth = false }: ScrollOptions): void {
  const box = scrollPanelOf(el);
  if (!box) return;
  const boxRect = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  // 상자 안 좌표 = 화면 좌표 차이 + 지금 스크롤 위치
  const top = r.top - boxRect.top + box.scrollTop;
  const bottom = top + r.height;

  let nextTop = box.scrollTop;
  if (block === "start") {
    nextTop = top - margin;
  } else if (top - margin < box.scrollTop) {
    nextTop = top - margin;
  } else if (bottom + margin > box.scrollTop + box.clientHeight) {
    nextTop = bottom + margin - box.clientHeight;
  }

  const behavior = smooth ? "smooth" : "auto";
  box.scrollTo({ top: Math.max(0, nextTop), behavior });

  // 넓은 표(overflow-x-auto)는 그 표 상자만 가로로 (패널 안쪽 상자만, 바깥은 건드리지 않음)
  for (let p = el.parentElement; p && p !== box; p = p.parentElement) {
    if (p.scrollWidth <= p.clientWidth) continue;
    const { overflowX } = getComputedStyle(p);
    if (overflowX !== "auto" && overflowX !== "scroll") continue;
    const pr = p.getBoundingClientRect();
    const left = r.left - pr.left + p.scrollLeft;
    const right = left + r.width;
    if (left < p.scrollLeft) p.scrollTo({ left, behavior });
    else if (right > p.scrollLeft + p.clientWidth) p.scrollTo({ left: right - p.clientWidth, behavior });
    break;
  }
}
