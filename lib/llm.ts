/**
 * LLM 제공사 전환 — LLM_PROVIDER(google | groq) + LLM_MODEL (서버 전용)
 *
 * - 기본: Google Gemini (GOOGLE_GENERATIVE_AI_API_KEY)
 * - 예비: Groq (GROQ_API_KEY, 모델은 GROQ_MODEL) — 시연 날 Gemini가 막히면 LLM_PROVIDER=groq 로 바꿔 즉시 전환
 *   (LLM_MODEL 은 Gemini 모델 ID라 Groq 로 바꿀 때 따로 고치지 않아도 되게 나눔)
 * - 자동 재시도·예비 모델로 넘기기는 T6에서
 */
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";

if (typeof window !== "undefined") {
  throw new Error("lib/llm.ts 는 서버에서만 쓸 수 있어요.");
}

const DEFAULT_MODEL = {
  google: "gemini-3.5-flash-lite",
  groq: "llama-3.3-70b-versatile",
} as const;

export type LlmProvider = keyof typeof DEFAULT_MODEL;

export function llmProvider(): LlmProvider {
  return process.env.LLM_PROVIDER === "groq" ? "groq" : "google";
}

/** 지금 설정된 채팅 모델 */
export function getModel() {
  const provider = llmProvider();
  if (provider === "groq") return groq(process.env.GROQ_MODEL || DEFAULT_MODEL.groq);
  return google(process.env.LLM_MODEL || DEFAULT_MODEL.google);
}
