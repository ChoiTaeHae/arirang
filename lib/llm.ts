/**
 * LLM 제공사 전환 + 예비 모델로 넘기기 (서버 전용, T6)
 *
 * - 기본: Google Gemini (GOOGLE_GENERATIVE_AI_API_KEY, 모델 LLM_MODEL)
 * - 예비: Groq (GROQ_API_KEY, 모델 GROQ_MODEL) — openai/gpt-oss-120b 는 OpenAI 가 공개한 모델을 Groq 이 실행 (OpenAI 키 필요 없음)
 * - LLM_PROVIDER=groq 면 처음부터 Groq 만 쓴다 (시연 날 수동 전환)
 *
 * 자동 넘기기 (LLM_PROVIDER=google 일 때):
 *   LLM_MODEL → (일시적 오류면 한 번 재시도) → LLM_FALLBACK_MODEL(설정했을 때만) → Groq(키가 있으면)
 *   넘기는 경우: 503·429·500·시간초과(첫 응답까지 FIRST_RESPONSE_MS) 같은 일시적 오류, 모델 없음(404)
 *   ※ gemini-3.5-flash 는 무료 등급에서 첫 응답이 1분 넘게 걸린 적이 있어(11/30 측정) 기본 체인에서 뺐다.
 *   응답이 이미 흘러나오기 시작한 뒤의 오류는 넘기지 않는다 (같은 답을 두 번 보내지 않게).
 */
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModelV4, LanguageModelV4CallOptions } from "@ai-sdk/provider";

if (typeof window !== "undefined") {
  throw new Error("lib/llm.ts 는 서버에서만 쓸 수 있어요.");
}

const DEFAULT_MODEL = {
  google: "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-120b",
} as const;

/** 첫 응답까지 이 시간이 넘으면 다음 모델로 */
const FIRST_RESPONSE_MS = 10_000;

export type LlmProvider = "google" | "groq";

export function llmProvider(): LlmProvider {
  return process.env.LLM_PROVIDER === "groq" ? "groq" : "google";
}

interface ChainItem {
  name: string;
  model: LanguageModelV4;
  retries: number;
  /** 이 모델을 부를 때 덧붙일 providerOptions */
  providerOptions?: LanguageModelV4CallOptions["providerOptions"];
}

/**
 * Groq 무료 등급은 분당 8,000토큰이라 생각(reasoning)을 짧게·숨김으로 해서 토큰을 아낀다 (11/30 측정: 기본값이면 한 시나리오에서 한도 초과).
 */
const GROQ_OPTIONS = { groq: { reasoningEffort: "low", reasoningFormat: "hidden" } } as const;

/** 시도할 모델 순서 (이름은 로그용) */
export function modelChain(): ChainItem[] {
  const groqId = process.env.GROQ_MODEL || DEFAULT_MODEL.groq;
  const groqModel: ChainItem = {
    name: `groq:${groqId}`,
    model: groq(groqId) as LanguageModelV4,
    retries: 1,
    providerOptions: GROQ_OPTIONS,
  };
  if (llmProvider() === "groq") return [groqModel];

  const main = process.env.LLM_MODEL || DEFAULT_MODEL.google;
  const backup = process.env.LLM_FALLBACK_MODEL;
  const chain: ChainItem[] = [{ name: `google:${main}`, model: google(main) as LanguageModelV4, retries: 1 }];
  if (backup && backup !== main) chain.push({ name: `google:${backup}`, model: google(backup) as LanguageModelV4, retries: 0 });
  if (process.env.GROQ_API_KEY) chain.push(groqModel);
  return chain;
}

/**
 * 잠깐 기다리면 풀릴 수 있는 오류 (같은 모델로 한 번 더 시도할 가치가 있음).
 * 시간초과는 다시 기다리면 채팅 제한 시간(30초)을 넘기므로 재시도하지 않고 바로 다음 모델로.
 */
function isTransient(error: unknown): boolean {
  const e = error as { statusCode?: number; name?: string; message?: string };
  if (e?.name === "TimeoutError") return false;
  if (e?.statusCode && [409, 429, 500, 502, 503, 504].includes(e.statusCode)) return true;
  return /overloaded|unavailable|ECONNRESET|fetch failed/i.test(`${e?.name ?? ""} ${e?.message ?? ""}`);
}

/** 다음 모델로 넘겨도 되는 오류인지: 일시적 오류 + 모델 없음(404). 키·요청 형식 오류는 넘겨도 같으므로 그대로 던짐 */
function shouldFallBack(error: unknown): boolean {
  const e = error as { statusCode?: number; name?: string; message?: string; cause?: unknown };
  const status = e?.statusCode;
  if (status && [404, 408, 409, 429, 500, 502, 503, 504].includes(status)) return true;
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return /TimeoutError|timed out|overloaded|unavailable|ECONNRESET|fetch failed|not found/i.test(text);
}

/** 429 에 "try again in 5.2s" 가 있으면 그 시간(ms). 너무 길면 null */
function retryAfterMs(error: unknown, maxMs = 9_000): number | null {
  const e = error as { statusCode?: number; message?: string };
  if (e?.statusCode !== 429) return null;
  const m = e.message?.match(/try again in ([\d.]+)s/i);
  if (!m) return null;
  const ms = Math.ceil(Number(m[1]) * 1000) + 300;
  return ms <= maxMs ? ms : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 사용자가 요청을 끊었으면(채팅 창을 닫는 등) 넘기지 않음 */
function userAborted(options: LanguageModelV4CallOptions): boolean {
  return options.abortSignal?.aborted === true;
}

/**
 * 한 번 시도: 첫 응답(doStream/doGenerate 가 돌아올 때)까지 FIRST_RESPONSE_MS 제한.
 * 응답이 오면 타이머만 끄고, 스트림은 사용자의 abortSignal 로만 끊긴다.
 */
async function attempt<T>(
  options: LanguageModelV4CallOptions,
  call: (opts: LanguageModelV4CallOptions) => PromiseLike<T>,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, FIRST_RESPONSE_MS);
  const onUserAbort = () => controller.abort(options.abortSignal?.reason);
  options.abortSignal?.addEventListener("abort", onUserAbort, { once: true });
  try {
    return await call({ ...options, abortSignal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw Object.assign(new Error(`첫 응답이 ${FIRST_RESPONSE_MS / 1000}초 안에 오지 않았어요`), {
        name: "TimeoutError",
        statusCode: 408,
      });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function tryChain<T>(
  options: LanguageModelV4CallOptions,
  run: (model: LanguageModelV4, opts: LanguageModelV4CallOptions) => PromiseLike<T>,
): Promise<T> {
  const chain = modelChain();
  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const { name, model, retries, providerOptions } = chain[i];
    const callOptions: LanguageModelV4CallOptions = providerOptions
      ? { ...options, providerOptions: { ...options.providerOptions, ...providerOptions } }
      : options;
    for (let tryNo = 0; tryNo <= retries; tryNo++) {
      try {
        const result = await attempt(callOptions, (opts) => run(model, opts));
        if (i > 0 || tryNo > 0) console.warn(`[llm] ${name} 으로 답함 (${i > 0 ? "예비 모델" : "재시도"})`);
        return result;
      } catch (error) {
        lastError = error;
        if (userAborted(options) || !shouldFallBack(error)) throw error;
        console.warn(`[llm] ${name} 실패 (${tryNo + 1}번째):`, (error as Error)?.message?.slice(0, 120));
        if (!isTransient(error)) break; // 모델 없음 같은 오류는 재시도하지 않고 바로 다음 모델로
        const wait = retryAfterMs(error);
        if (wait && tryNo < retries) await sleep(wait); // 분당 한도: 잠깐 기다렸다 같은 모델로
      }
    }
  }
  throw lastError;
}

/**
 * 지금 설정된 채팅 모델. 여러 모델을 순서대로 시도하는 하나의 모델처럼 동작한다.
 * streamText 의 maxRetries 는 0 으로 두고 재시도는 여기서 한다.
 */
export function getModel(): LanguageModelV4 {
  const chain = modelChain();
  return {
    specificationVersion: "v4",
    provider: "arirang",
    modelId: chain.map((c) => c.name).join(" > "),
    supportedUrls: chain[0].model.supportedUrls,
    doGenerate: (options) => tryChain(options, (m, o) => m.doGenerate(o)),
    doStream: (options) => tryChain(options, (m, o) => m.doStream(o)),
  };
}
