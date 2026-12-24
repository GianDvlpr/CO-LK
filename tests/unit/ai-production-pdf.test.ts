import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { executeAiTool } from "@/modules/ai-chat/application/tools";
import { productionPdfTool } from "@/modules/ai-chat/application/production-pdf";
import { chatWithOpenAi } from "@/modules/ai-chat/infrastructure/provider-client";

const order = { id: "order-1", number: "OP-2026-000003", targetType: "PRODUCT", productVariantId: "variant-1" };

function mockDatabase(orders: Array<{ id: string; number: string; targetType: string; productVariantId: string | null }>) {
  const findMany = vi.fn().mockResolvedValue(orders);
  return { database: { productionOrder: { findMany } } as unknown as PrismaClient, findMany };
}

describe("descarga de hoja de producción desde el chat", () => {
  it.each([
    ["0003", { startsWith: "OP-", endsWith: "-000003" }],
    ["op-2026-000003", "OP-2026-000003"],
  ])("resuelve %s dentro de la empresa", async (reference, number) => {
    const { database, findMany } = mockDatabase([order]);
    expect(await executeAiTool(database, "company-1", productionPdfTool.name, { orderReference: reference })).toMatchObject({
      kind: "production_pdf",
      document: { id: order.id, number: order.number },
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: "company-1", number } }));
  });

  it("muestra los códigos completos cuando el correlativo es ambiguo", async () => {
    const { database } = mockDatabase([order, { ...order, id: "order-2", number: "OP-2025-000003" }]);
    const result = await executeAiTool(database, "company-1", productionPdfTool.name, { orderReference: "0003" });
    expect(result).toMatchObject({ answer: expect.stringContaining("OP-2026-000003, OP-2025-000003") });
    expect(result).not.toHaveProperty("document");
  });

  it("responde sin botón si falta la orden o no admite el formato", async () => {
    const missing = mockDatabase([]);
    const incompatible = mockDatabase([{ ...order, targetType: "INTERMEDIATE", productVariantId: null }]);
    const input = { orderReference: "0003" };
    expect(await executeAiTool(missing.database, "company-1", productionPdfTool.name, input)).toEqual({
      kind: "production_pdf", answer: expect.stringContaining("No encontré una orden"),
    });
    expect(await executeAiTool(incompatible.database, "company-1", productionPdfTool.name, input)).toEqual({
      kind: "production_pdf", answer: expect.stringContaining("no tiene hoja de producción por talla en PDF"),
    });
  });

  it("pide una referencia de producción sin consultar por un código de pedido", async () => {
    const { database, findMany } = mockDatabase([]);
    expect(await executeAiTool(database, "company-1", productionPdfTool.name, { orderReference: "PED-2026-000003" })).toEqual({
      kind: "production_pdf", answer: expect.stringContaining("Indica el código de la orden de producción"),
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it("entrega la respuesta del sistema sin reenviar el resultado al proveedor", async () => {
    const { database } = mockDatabase([order]);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      output: [{ type: "function_call", name: productionPdfTool.name, call_id: "pdf-1", arguments: '{"orderReference":"0003"}' }],
    }));
    const result = await chatWithOpenAi(
      { provider: "openai", apiKey: "test", model: "test-model", timeoutMs: 5_000, maxToolRounds: 1 },
      "Responde en español.",
      [{ role: "user", content: "Descarga el PDF de la hoja de producción de la orden 0003" }],
      [productionPdfTool],
      (name, input) => executeAiTool(database, "company-1", name, input),
      fetcher,
    );
    expect(result.answer).toContain("OP-2026-000003 está disponible para descargar");
    expect(result.productionPdf).toEqual({ id: order.id, number: order.number });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
