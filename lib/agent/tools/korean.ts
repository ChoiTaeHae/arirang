/**
 * 한국어 조사 고르기 — 사람 이름·역할 뒤에 붙는 은/는, 이/가 등을 받침에 맞게.
 * 알림·확인 카드 문구가 "한별빛이(가)"처럼 나오지 않게 하려고 쓴다.
 */

const DIGIT_HAS_BATCHIM: Record<string, boolean> = {
  "0": true, // 영
  "1": true, // 일
  "2": false, // 이
  "3": true, // 삼
  "4": false, // 사
  "5": false, // 오
  "6": true, // 육
  "7": true, // 칠
  "8": true, // 팔
  "9": false, // 구
};

/** 마지막 글자 받침: null = 판단 불가, 0 = 없음, 8 = ㄹ, 그 밖 = 있음 */
function finalConsonant(word: string): number | null {
  const last = word.trim().slice(-1);
  if (!last) return null;
  if (last in DIGIT_HAS_BATCHIM) return DIGIT_HAS_BATCHIM[last] ? (last === "1" || last === "7" || last === "8" ? 8 : 1) : 0;
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return code % 28;
}

const PAIRS = {
  "이/가": ["이", "가"],
  "은/는": ["은", "는"],
  "을/를": ["을", "를"],
  "과/와": ["과", "와"],
  "이에요/예요": ["이에요", "예요"],
  "으로/로": ["으로", "로"],
} as const;

export type JosaPair = keyof typeof PAIRS;

/** josa("한별빛", "이/가") → "한별빛이" · josa("오은솔", "은/는") → "오은솔은" */
export function josa(word: string, pair: JosaPair): string {
  const [withBatchim, without] = PAIRS[pair];
  const fc = finalConsonant(word);
  if (fc === null) return `${word}${withBatchim}`; // 한글·숫자가 아니면 받침 있는 쪽으로
  // "으로/로": 받침 없거나 ㄹ 받침이면 "로"
  if (pair === "으로/로") return `${word}${fc === 0 || fc === 8 ? without : withBatchim}`;
  return `${word}${fc === 0 ? without : withBatchim}`;
}

/** ["가", "나", "다"] → "가, 나와 다" (마지막 앞에 와/과) */
export function joinAnd(words: string[]): string {
  if (words.length <= 1) return words.join("");
  const head = words.slice(0, -1);
  const last = words[words.length - 1];
  const glue = josa(head[head.length - 1], "과/와").slice(head[head.length - 1].length);
  return `${head.join(", ")}${glue} ${last}`;
}
