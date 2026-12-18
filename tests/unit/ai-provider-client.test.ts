import { describe, expect, it, vi } from "vitest";
import { chatWithAnthropic, chatWithOpenAi, chatWithOpenAiCompatible } from "@/modules/ai-chat/infrastructure/provider-client";

const tool = {
  name: "get_sales_summary",
  description: "Resumen de ventas",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

const quotationTool = {
  name: "prepare_quotation",
  description: "Prepara una cotización",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

const readyQuotation = {
  kind: "quotation_preview",
  ready: true,
  issues: [],
  draft: {
    customer: { name: "CALZADOS JAGUAR SAC" },
    product: { matrixCode: "A0924RB" },
    currency: { symbol: "S/" },
    totals: { total: "850.00" },
    lines: [{}, {}, {}, {}],
  },
};

const readyOrder = {
  kind: "order_preview",
  ready: true,
  issues: [],
  draft: {
    customer: { name: "CALZADOS JAGUAR SAC" },
    product: { matrixCode: "A0924RB" },
    currency: { symbol: "S/" },
    total: "780.37",
    lines: [{}, {}, {}, {}],
  },
};

const readyProduction = {
  kind: "production_preview",
  ready: true,
  issues: [],
  draft: {
    salesOrder: { number: "PED-2026-000123" },
    product: { matrixCode: "A0924RB" },
    totalPairs: "130",
    lines: [{}, {}, {}, {}],
  },
};

const readySale = {
  kind: "sale_preview",
  ready: true,
  issues: [],
  draft: {
    customer: { name: "CALZADOS JAGUAR SAC" },
    salesOrders: [{ number: "PED-2026-000123" }],
    currency: { symbol: "S/" },
    totals: { total: "460.41" },
  },
};

const readyInvoice = {
  kind: "invoice_preview",
  ready: true,
  issues: [],
  draft: {
    sale: { number: "VTA-2026-000123" },
    customer: { name: "CALZADOS JAGUAR SAC" },
    series: { code: "F001" },
    totals: { total: "212.49" },
  },
};

const readySenderGuide = {
  kind: "guide_preview",
  guideKind: "SENDER_GUIDE",
  ready: true,
  issues: [],
  draft: {
    kind: "SENDER_GUIDE",
    sale: { number: "VTA-2026-000123" },
    customer: { name: "CALZADOS JAGUAR SAC" },
    series: { code: "T001" },
    items: [{}, {}],
  },
};

describe("clientes de proveedores de IA", () => {
  it("prepara la confirmación de un pedido y deja la acción en el botón", async () => {
    const confirmationTool = { ...tool, name: "prepare_order_confirmation" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      output: [{
        type: "function_call", call_id: "confirm-1", name: confirmationTool.name,
        arguments: JSON.stringify({ orderReference: "0003" }),
      }],
    }));
    const execute = vi.fn(async () => ({ kind: "order_confirmation", ready: true, draft: { number: "PED-2026-000003" } }));
    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Confirma el pedido 0003" }],
      [confirmationTool], execute, fetcher,
    );
    expect(result.answer).toContain("pulsa «Confirmar pedido»");
    expect(result.answer).toContain("PED-2026-000003");
    expect(execute).toHaveBeenCalledWith(confirmationTool.name, { orderReference: "0003" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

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

  it("finaliza una cotización lista sin permitir que OpenAI repita la herramienta", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "quote-1", name: quotationTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const execute = vi.fn(async () => readyQuotation);

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Cotiza Jaguar 924" }],
      [quotationTool],
      execute,
      fetcher,
    );

    expect(result.answer).toContain("CALZADOS JAGUAR SAC");
    expect(result.answer).toContain("A0924RB");
    expect(result.answer).toContain("Confirmar y crear cotización");
    expect(result.toolsUsed).toEqual([quotationTool.name]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("reserva una respuesta final después del máximo de rondas de herramientas", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output: [{ type: "function_call", call_id: "call-1", name: tool.name, arguments: "{}" }],
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output_text: "Respuesta posterior a la herramienta.",
        output: [],
      }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Consulta ventas" }],
      [tool],
      vi.fn(async () => ({ salesCount: 3 })),
      fetcher,
    );

    expect(result.answer).toBe("Respuesta posterior a la herramienta.");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("finaliza un pedido listo sin repetir la herramienta", async () => {
    const orderTool = { ...quotationTool, name: "prepare_order", description: "Prepara un pedido" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "order-1", name: orderTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Prepara un pedido para Jaguar" }],
      [orderTool],
      vi.fn(async () => readyOrder),
      fetcher,
    );

    expect(result.answer).toContain("vista previa del pedido");
    expect(result.answer).toContain("Confirmar y crear pedido");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("finaliza una vista previa de producción sin repetir la herramienta", async () => {
    const productionTool = { ...quotationTool, name: "prepare_production", description: "Prepara producción" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "production-1", name: productionTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Prepara producción para PED-2026-000123" }],
      [productionTool],
      vi.fn(async () => readyProduction),
      fetcher,
    );

    expect(result.answer).toContain("PED-2026-000123");
    expect(result.answer).toContain("Confirmar y crear orden");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("finaliza una vista previa de venta sin repetir la herramienta", async () => {
    const saleTool = { ...quotationTool, name: "prepare_sale", description: "Prepara una venta" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "sale-1", name: saleTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Prepara la venta de PED-2026-000123" }],
      [saleTool],
      vi.fn(async () => readySale),
      fetcher,
    );

    expect(result.answer).toContain("CALZADOS JAGUAR SAC");
    expect(result.answer).toContain("Confirmar y crear venta");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("finaliza una vista previa de factura sin repetir la herramienta", async () => {
    const invoiceTool = { ...quotationTool, name: "prepare_invoice", description: "Prepara una factura" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "invoice-1", name: invoiceTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Prepara la factura de VTA-2026-000123" }],
      [invoiceTool],
      vi.fn(async () => readyInvoice),
      fetcher,
    );

    expect(result.answer).toContain("VTA-2026-000123");
    expect(result.answer).toContain("Emitir factura a SUNAT");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("finaliza una guía remitente sin convertirla en transportista", async () => {
    const guideTool = { ...quotationTool, name: "prepare_sender_guide", description: "Prepara una guía remitente" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      output: [{ type: "function_call", call_id: "guide-1", name: guideTool.name, arguments: "{}" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Prepara la guía remitente de VTA-2026-000123" }],
      [guideTool],
      vi.fn(async () => readySenderGuide),
      fetcher,
    );

    expect(result.answer).toContain("guía remitente");
    expect(result.answer).not.toContain("guía transportista");
    expect(result.answer).toContain("Emitir guía remitente");
    expect(fetcher).toHaveBeenCalledTimes(1);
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

  it("consulta el estado de respuestas NVIDIA que quedan pendientes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ requestId: "12345678-1234-1234-1234-123456789012" }), {
        status: 202,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ requestId: "12345678-1234-1234-1234-123456789012" }), {
        status: 202,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "Respuesta final de NVIDIA." } }],
      }), { status: 200, headers: { "content-type": "application/json" } }));

    const result = await chatWithOpenAiCompatible(
      {
        provider: "nvidia",
        apiKey: "nvidia-test",
        model: "minimaxai/minimax-m3.1-flash",
        apiUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
        timeoutMs: 5_000,
        maxToolRounds: 1,
      },
      "Responde en español.",
      [{ role: "user", content: "Hola" }],
      [tool],
      vi.fn(),
      fetcher,
      0,
    );

    expect(result.answer).toBe("Respuesta final de NVIDIA.");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[1]?.[0]).toBe("https://integrate.api.nvidia.com/v1/status/12345678-1234-1234-1234-123456789012");
    expect(fetcher.mock.calls[2]?.[1]?.method).toBe("GET");
  });

  it("explica cuando la clave no tiene acceso al modelo", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("Unauthorized access", { status: 403 }));

    await expect(chatWithOpenAiCompatible(
      {
        provider: "nvidia",
        apiKey: "nvidia-test",
        model: "moonshotai/kimi-k3.1-pro",
        apiUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
        timeoutMs: 5_000,
        maxToolRounds: 1,
      },
      "Responde en español.",
      [{ role: "user", content: "Hola" }],
      [tool],
      vi.fn(),
      fetcher,
      0,
    )).rejects.toThrow("no tiene acceso al modelo solicitado");
  });
});
