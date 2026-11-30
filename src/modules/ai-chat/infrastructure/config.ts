import { readServerEnv } from "@/lib/env/server";
import type { AiModelOption, AiProvider } from "@/modules/ai-chat/domain/types";

export type AiProviderConfig = {
  provider: AiProvider;
  apiKey: string;
  model: string;
  apiUrl?: string;
  timeoutMs: number;
  maxToolRounds: number;
};

export const NVIDIA_BUILD_MODELS = [
  { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro · acceso según cuenta" },
  { id: "mistralai/mistral-large-4-1t-a52b", label: "Mistral Large 4" },
  { id: "nvidia/nemotron-3.5-bolt-e4b", label: "Nemotron 3.5 Bolt" },
  { id: "minimaxai/minimax-m3.1-flash", label: "MiniMax M3.1 Flash" },
  { id: "z-ai/glm-5.3-flash", label: "GLM 5.3 Flash" },
  { id: "poolside/laguna-xs-2.1", label: "Laguna XS 2.1" },
] as const;

const nvidiaModelIds = new Set<string>(NVIDIA_BUILD_MODELS.map((model) => model.id));

export function getAiModelOptions(isSuperadmin: boolean): AiModelOption[] {
  const env = readServerEnv();
  const options: AiModelOption[] = [];

  if (env.OPENAI_API_KEY) {
    options.push({ key: "openai", provider: "openai", label: "OpenAI / ChatGPT", group: "general" });
  }
  if (env.ANTHROPIC_API_KEY) {
    options.push({ key: "anthropic", provider: "anthropic", label: "Anthropic / Claude", group: "general" });
  }
  if (env.DEEPSEEK_API_KEY) {
    options.push({ key: "deepseek", provider: "deepseek", label: "DeepSeek", group: "general" });
  }
  if (isSuperadmin && env.NVIDIA_API_KEY) {
    options.push(...NVIDIA_BUILD_MODELS.map((model) => ({
      key: `nvidia:${model.id}`,
      provider: "nvidia" as const,
      model: model.id,
      label: model.label,
      group: "nvidia" as const,
      experimental: true,
    })));
  }

  return options;
}

export function readAiProviderConfig(
  provider: AiProvider,
  requestedModel: string | undefined,
  isSuperadmin: boolean,
): AiProviderConfig | null {
  const env = readServerEnv();
  const common = { timeoutMs: env.AI_CHAT_TIMEOUT_MS, maxToolRounds: env.AI_CHAT_MAX_TOOL_ROUNDS };

  if (provider === "openai" && env.OPENAI_API_KEY) {
    return { provider, apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, ...common };
  }
  if (provider === "anthropic" && env.ANTHROPIC_API_KEY) {
    return { provider, apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL, ...common };
  }
  if (provider === "deepseek" && env.DEEPSEEK_API_KEY) {
    return {
      provider,
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL,
      apiUrl: "https://api.deepseek.com/chat/completions",
      ...common,
    };
  }
  if (
    provider === "nvidia" &&
    isSuperadmin &&
    env.NVIDIA_API_KEY &&
    requestedModel &&
    nvidiaModelIds.has(requestedModel)
  ) {
    return {
      provider,
      apiKey: env.NVIDIA_API_KEY,
      model: requestedModel,
      apiUrl: `${env.NVIDIA_AI_BASE_URL.replace(/\/$/, "")}/chat/completions`,
      ...common,
    };
  }

  return null;
}
