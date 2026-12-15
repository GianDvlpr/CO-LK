import { readServerEnv } from "@/lib/env/server";
import type { PrismaClient } from "@prisma/client";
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
  { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro", rating: 5 },
  { id: "qwen/qwen4-35b-a3b", label: "Qwen 4 35B A3B", rating: 5 },
  { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", label: "Nemotron 3.5 Super VL", rating: 5 },
  { id: "nvidia/nemotron-3-ultra-550b-a55b", label: "Nemotron 3 Ultra", rating: 5 },
  { id: "nvidia/nemotron-3.5-bolt-e4b", label: "Nemotron 3.5 Bolt", rating: 4 },
  { id: "minimaxai/minimax-m3.1-flash", label: "MiniMax M3.1 Flash", rating: 4 },
  { id: "z-ai/glm-5.3-flash", label: "GLM 5.3 Flash", rating: 5 },
] as const;

const RETIRED_NVIDIA_MODELS = new Set(["mistralai/mistral-large-4-1t-a52b", "poolside/laguna-xs-2.1"]);

const nvidiaModelIds = new Set<string>(NVIDIA_BUILD_MODELS.map((model) => model.id));

type AiModelConfigurationRow = {
  id: string;
  provider: string;
  model: string;
  label: string;
  active: boolean;
};

export type AiModelAdministrationItem = AiModelConfigurationRow & {
  configured: boolean;
  rating: number;
  system: boolean;
};

function knownModelRating(provider: AiProvider, model: string) {
  if (provider === "openai" || provider === "anthropic") return 5;
  if (provider === "deepseek") return 4;
  return NVIDIA_BUILD_MODELS.find((item) => item.id === model)?.rating ?? 3;
}

function providerConfigured(provider: AiProvider) {
  const env = readServerEnv();
  if (provider === "openai") return Boolean(env.OPENAI_API_KEY);
  if (provider === "anthropic") return Boolean(env.ANTHROPIC_API_KEY);
  if (provider === "deepseek") return Boolean(env.DEEPSEEK_API_KEY);
  return Boolean(env.NVIDIA_API_KEY);
}

function defaultModelDefinitions() {
  const env = readServerEnv();
  return [
    { key: "openai", provider: "openai" as const, model: env.OPENAI_MODEL, label: "OpenAI / ChatGPT", rating: 5, group: "general" as const },
    { key: "anthropic", provider: "anthropic" as const, model: env.ANTHROPIC_MODEL, label: "Anthropic / Claude", rating: 5, group: "general" as const },
    { key: "deepseek", provider: "deepseek" as const, model: env.DEEPSEEK_MODEL, label: "DeepSeek", rating: 4, group: "general" as const },
    ...NVIDIA_BUILD_MODELS.map((model) => ({
      key: `nvidia:${model.id}`,
      provider: "nvidia" as const,
      model: model.id,
      label: model.label,
      rating: model.rating,
      group: "nvidia" as const,
      experimental: true,
    })),
  ];
}

export function getAiModelOptions(isSuperadmin: boolean): AiModelOption[] {
  return defaultModelDefinitions().filter((item) => providerConfigured(item.provider) && (item.provider !== "nvidia" || isSuperadmin));
}

export function mergeAiModelOptions(rows: AiModelConfigurationRow[], isSuperadmin: boolean): AiModelOption[] {
  const overrides = new Map(rows.map((row) => [`${row.provider}:${row.model}`, row]));
  const options: AiModelOption[] = [];
  for (const item of defaultModelDefinitions()) {
    const override = overrides.get(`${item.provider}:${item.model}`);
    overrides.delete(`${item.provider}:${item.model}`);
    if ((override?.active ?? true) && providerConfigured(item.provider) && (item.provider !== "nvidia" || isSuperadmin)) {
      options.push({ ...item, label: override?.label ?? item.label });
    }
  }
  for (const row of overrides.values()) {
    const provider = row.provider as AiProvider;
    if (!row.active || !providerConfigured(provider) || (provider === "nvidia" && (!isSuperadmin || RETIRED_NVIDIA_MODELS.has(row.model)))) continue;
    options.push({
      key: `${provider}:${row.model}`,
      provider,
      model: row.model,
      label: row.label,
      rating: knownModelRating(provider, row.model),
      group: provider === "nvidia" ? "nvidia" : "general",
      experimental: provider === "nvidia",
    });
  }
  return options;
}

export async function getManagedAiModelOptions(database: PrismaClient, companyId: string, isSuperadmin: boolean) {
  const rows = await database.aiModelConfiguration.findMany({ where: { companyId }, select: { id: true, provider: true, model: true, label: true, active: true }, orderBy: [{ provider: "asc" }, { label: "asc" }] });
  return mergeAiModelOptions(rows, isSuperadmin);
}

export async function getAiModelAdministrationItems(database: PrismaClient, companyId: string): Promise<AiModelAdministrationItem[]> {
  const rows = await database.aiModelConfiguration.findMany({ where: { companyId }, select: { id: true, provider: true, model: true, label: true, active: true }, orderBy: [{ provider: "asc" }, { label: "asc" }] });
  const overrides = new Map(rows.map((row) => [`${row.provider}:${row.model}`, row]));
  const items: AiModelAdministrationItem[] = defaultModelDefinitions().map((item) => {
    const override = overrides.get(`${item.provider}:${item.model}`);
    overrides.delete(`${item.provider}:${item.model}`);
    return {
      id: override?.id ?? `system:${item.provider}:${item.model}`,
      provider: item.provider,
      model: item.model,
      label: override?.label ?? item.label,
      active: override?.active ?? true,
      configured: providerConfigured(item.provider),
      rating: item.rating,
      system: true,
    };
  });
  for (const row of overrides.values()) {
    const provider = row.provider as AiProvider;
    if (provider === "nvidia" && RETIRED_NVIDIA_MODELS.has(row.model)) continue;
    items.push({ ...row, configured: providerConfigured(provider), rating: knownModelRating(provider, row.model), system: false });
  }
  return items;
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

export async function readManagedAiProviderConfig(
  database: PrismaClient,
  companyId: string,
  provider: AiProvider,
  requestedModel: string | undefined,
  isSuperadmin: boolean,
): Promise<AiProviderConfig | null> {
  const options = await getManagedAiModelOptions(database, companyId, isSuperadmin);
  const selected = options.find((item) => item.provider === provider && (!requestedModel || item.model === requestedModel));
  if (!selected?.model) return null;
  const env = readServerEnv();
  const common = { timeoutMs: env.AI_CHAT_TIMEOUT_MS, maxToolRounds: env.AI_CHAT_MAX_TOOL_ROUNDS };
  if (provider === "openai" && env.OPENAI_API_KEY) return { provider, apiKey: env.OPENAI_API_KEY, model: selected.model, ...common };
  if (provider === "anthropic" && env.ANTHROPIC_API_KEY) return { provider, apiKey: env.ANTHROPIC_API_KEY, model: selected.model, ...common };
  if (provider === "deepseek" && env.DEEPSEEK_API_KEY) return { provider, apiKey: env.DEEPSEEK_API_KEY, model: selected.model, apiUrl: "https://api.deepseek.com/chat/completions", ...common };
  if (provider === "nvidia" && isSuperadmin && env.NVIDIA_API_KEY) return { provider, apiKey: env.NVIDIA_API_KEY, model: selected.model, apiUrl: `${env.NVIDIA_AI_BASE_URL.replace(/\/$/, "")}/chat/completions`, ...common };
  return null;
}
