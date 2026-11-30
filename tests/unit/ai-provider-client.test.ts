import { describe, expect, it, vi } from "vitest";
import { chatWithAnthropic, chatWithOpenAi, chatWithOpenAiCompatible } from "@/modules/ai-chat/infrastructure/provider-client";

const tool = {
  name: "get_sales_summary",
  description: "Resumen de ventas",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

describe("clientes de proveedores de IA", () => {
  it("ejecuta herramientas con OpenAI y retorna el texto final", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output: [{ type: "function_call", call_id: "call-1", name: tool.name, arguments: "{}" }],
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output_text: "Se registraron 3 ventas.",
        output: [{ type: "message", content: [{ type: "output_text", text: "Se registraron 3 ventas." }] }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
    const execute = vi.fn(async () => ({ salesCount: 3 }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 3 },
      "Responde en español.",
      [{ role: "user", content: "¿Cuántas ventas hay?" }],
      [tool],
      execute,
      fetcher,
    );

    expect(result).toEqual({ answer: "Se registraron 3 ventas.", toolsUsed: [tool.name] });
    expect(execute).toHaveBeenCalledWith(tool.name, {});
    const secondBody = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(secondBody.input).toContainEqual({ type: "function_call_output", call_id: "call-1", output: JSON.stringify({ salesCount: 3 }) });
    expect(secondBody.store).toBe(false);
  });

  it("ejecuta herramientas con Claude y retorna el texto final", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        content: [{ type: "tool_use", id: "tool-1", name: tool.name, input: {} }],
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        content: [{ type: "text", text: "Se registraron 2 ventas." }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
    const execute = vi.fn(async () => ({ salesCount: 2 }));

    const result = await chatWithAnthropic(
      { provider: "anthropic", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 3 },
      "Responde en español.",
      [{ role: "user", content: "¿Cuántas ventas hay?" }],
      [tool],
      execute,
      fetcher,
    );

    expect(result).toEqual({ answer: "Se registraron 2 ventas.", toolsUsed: [tool.name] });
    expect(execute).toHaveBeenCalledWith(tool.name, {});
    const secondBody = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(secondBody.messages.at(-1).content).toContainEqual({ type: "tool_result", tool_use_id: "tool-1", content: JSON.stringify({ salesCount: 2 }) });
  });

  it("no expone las claves en el cuerpo enviado", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ output_text: "Listo", output: [] }), { status: 200, headers: { "content-type": "application/json" } }));
    await chatWithOpenAi(
      { provider: "openai", apiKey: "secret-key", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Sistema",
      [{ role: "user", content: "Hola" }],
      [tool],
      vi.fn(),
      fetcher,
    );
    expect(String(fetcher.mock.calls[0]?.[1]?.body)).not.toContain("secret-key");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ authorization: "Bearer secret-key" });
  });

  it("ejecuta herramientas con proveedores compatibles y conserva el modelo seleccionado", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "call-2", type: "function", function: { name: tool.name, arguments: "{}" } }],
        } }],
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "Se registraron 4 ventas." } }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
    const execute = vi.fn(async () => ({ salesCount: 4 }));

    const result = await chatWithOpenAiCompatible(
      {
        provider: "nvidia",
        apiKey: "nvidia-test",
        model: "z-ai/glm-5.3-flash",
        apiUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
        timeoutMs: 5_000,
        maxToolRounds: 3,
      },
      "Responde en español.",
      [{ role: "user", content: "¿Cuántas ventas hay?" }],
      [tool],
      execute,
      fetcher,
    );

    expect(result).toEqual({ answer: "Se registraron 4 ventas.", toolsUsed: [tool.name] });
    expect(fetcher.mock.calls[0]?.[0]).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ authorization: "Bearer nvidia-test" });
    const firstBody = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(firstBody.model).toBe("z-ai/glm-5.3-flash");
    const secondBody = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(secondBody.messages.at(-1)).toMatchObject({
      role: "tool",
      tool_call_id: "call-2",
      content: JSON.stringify({ salesCount: 4 }),
    });
  });
});
