/**
 * 스냅샷 메모리 캐시 (GET /api/sheets, POST /api/chat 이 같이 씀).
 *
 * 구글 시트 읽기 한도는 서비스 계정당 **분당 60회**이고, 스냅샷 한 번 = 시스템 시트 1 + 파일 수(지금 4) = 5회.
 * 화면은 5초마다 부르지만 9초 동안 재사용해서 실제 읽기는 약 10초에 한 번(분당 ~30회)으로 둔다.
 * 그래야 채팅·확인 실행이 쓸 여유가 남는다 (3초였을 때 polling 만으로 한도를 넘어 429가 났음, 12/1).
 * 남이 구글 시트에서 직접 고친 내용은 최대 ~10초 늦게 보인다. 아리랑이 쓴 것은 아래처럼 바로 보인다.
 * 시트를 쓰는 곳(/api/chat/confirm, /api/swaps/[id], 교환 요청 만료 처리)은 끝에서 `invalidateSnapshot()`으로
 * 캐시를 비운다 — 그러지 않으면 화면이 바로 다시 읽어도 쓰기 전 스냅샷(예: 새 시트 탭이 없는)을 받는다.
 *
 * 라우트마다 번들이 따로 만들어져도 같은 캐시를 보도록 globalThis 에 둔다.
 */
import type { ClubSnapshot } from "@/lib/types";
import { readClubSnapshot } from "./read";

const CACHE_MS = 9000;

type Entry = { at: number; promise: Promise<ClubSnapshot> };
const store = globalThis as typeof globalThis & { __arirangSnapshotCache?: Map<string, Entry> };
const cache = (store.__arirangSnapshotCache ??= new Map<string, Entry>());

/** 지금은 동아리가 하나뿐(SPREADSHEET_ID)이라 키도 하나. 동아리가 늘면 시스템 시트 ID 로 나눌 것 */
const KEY = "club";

export function loadSnapshot(): Promise<ClubSnapshot> {
  const hit = cache.get(KEY);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;

  const promise = readClubSnapshot();
  cache.set(KEY, { at: Date.now(), promise });
  // 실패한 결과는 캐시에 남기지 않음 → 다음 요청이 바로 다시 시도
  promise.catch(() => {
    if (cache.get(KEY)?.promise === promise) cache.delete(KEY);
  });
  return promise;
}

/** 시트에 쓴 뒤 부른다. 다음 GET /api/sheets 는 구글 시트를 새로 읽는다 */
export function invalidateSnapshot(): void {
  cache.clear();
}
