import { readServerEnv } from "@/lib/env/server";
import type { AiProvider } from "@/modules/ai-chat/domain/types";

export type AiProviderConfig = {
  provider: AiProvider;
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxToolRounds: number;
};

export function getAiProviderAvailability() {
  const env = readServerEnv();
  return {
    openai: Boolean(env.OPENAI_API_KEY),
    anthropic: Boolean(env.ANTHROPIC_API_KEY),
  };
}

export function readAiProviderConfig(provider: AiProvider): AiProviderConfig | null {
  const env = readServerEnv();
  const apiKey = provider === "openai" ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return {
    provider,
    apiKey,
    model: provider === "openai" ? env.OPENAI_MODEL : env.ANTHROPIC_MODEL,
    timeoutMs: env.AI_CHAT_TIMEOUT_MS,
    maxToolRounds: env.AI_CHAT_MAX_TOOL_ROUNDS,
  };
}
