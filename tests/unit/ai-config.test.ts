import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAiModelOptions,
  mergeAiModelOptions,
  NVIDIA_BUILD_MODELS,
  readAiProviderConfig,
} from "@/modules/ai-chat/infrastructure/config";

describe("configuración de modelos de IA", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("expone DeepSeek cuando su clave está configurada", () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "deepseek-test");

    expect(getAiModelOptions(false)).toContainEqual(expect.objectContaining({
      key: "deepseek",
      provider: "deepseek",
      label: "DeepSeek",
    }));
  });

  it("reserva los modelos de NVIDIA para SUPERADMIN", () => {
    vi.stubEnv("NVIDIA_API_KEY", "nvidia-test");

    expect(getAiModelOptions(false).filter((model) => model.provider === "nvidia")).toHaveLength(0);
    expect(getAiModelOptions(true).filter((model) => model.provider === "nvidia")).toHaveLength(NVIDIA_BUILD_MODELS.length);
  });

  it("reemplaza Mistral y Laguna por Qwen y Nemotron con valoración", () => {
    vi.stubEnv("NVIDIA_API_KEY", "nvidia-test");
    const models = getAiModelOptions(true);
    expect(models.map((item) => item.model)).not.toContain("mistralai/mistral-large-4-1t-a52b");
    expect(models.map((item) => item.model)).not.toContain("poolside/laguna-xs-2.1");
    expect(models).toEqual(expect.arrayContaining([
      expect.objectContaining({ model: "qwen/qwen4-35b-a3b", rating: 5 }),
      expect.objectContaining({ model: "nvidia/nemotron-3.5-super-vl-120b-a12b", rating: 5 }),
      expect.objectContaining({ model: "nvidia/nemotron-3-ultra-550b-a55b", rating: 5 }),
    ]));
  });

  it("rechaza modelos NVIDIA no autorizados o solicitados por otro rol", () => {
    vi.stubEnv("NVIDIA_API_KEY", "nvidia-test");
    const allowedModel = NVIDIA_BUILD_MODELS[0].id;

    expect(readAiProviderConfig("nvidia", allowedModel, false)).toBeNull();
    expect(readAiProviderConfig("nvidia", "otro/modelo", true)).toBeNull();
    expect(readAiProviderConfig("nvidia", allowedModel, true)).toMatchObject({
      provider: "nvidia",
      model: allowedModel,
      apiKey: "nvidia-test",
    });
  });

  it("aplica altas y desactivaciones administradas sin exponer NVIDIA a otros roles", () => {
    vi.stubEnv("OPENAI_API_KEY", "openai-test");
    vi.stubEnv("NVIDIA_API_KEY", "nvidia-test");
    const defaultOpenAi = getAiModelOptions(false).find((item) => item.provider === "openai")!;
    const rows = [
      { id: "disabled", provider: "openai", model: defaultOpenAi.model!, label: "OpenAI desactivado", active: false },
      { id: "custom", provider: "openai", model: "gpt-custom", label: "Modelo personalizado", active: true },
      { id: "nvidia", provider: "nvidia", model: "custom/nvidia", label: "NVIDIA personalizado", active: true },
    ];

    expect(mergeAiModelOptions(rows, false).map((item) => item.model)).toEqual(["gpt-custom"]);
    expect(mergeAiModelOptions(rows, true)).toContainEqual(expect.objectContaining({ model: "custom/nvidia", provider: "nvidia" }));
  });
});
