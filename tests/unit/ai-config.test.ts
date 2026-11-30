import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAiModelOptions,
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
});
