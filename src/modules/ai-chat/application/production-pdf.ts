import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { commercialNumberFilter, orderReferenceSchema } from "@/modules/ai-chat/application/order-reference";
import type { AiProductionPdf, AiToolDefinition } from "@/modules/ai-chat/domain/types";

const inputSchema = z.object({ orderReference: orderReferenceSchema });

export const productionPdfTool = {
  name: "find_production_pdf",
  description: "Localiza la hoja de producción PDF de una orden existente para mostrar su botón de descarga.",
  inputSchema: {
    type: "object",
    properties: { orderReference: { type: "string", description: "Código OP completo o correlativo tal como lo escribió el usuario, por ejemplo OP-2026-000003 o 0003." } },
    required: ["orderReference"],
    additionalProperties: false,
  },
} as const satisfies AiToolDefinition;

type ProductionPdfResult = { kind: "production_pdf"; answer: string; document?: AiProductionPdf };

export async function findProductionPdf(database: PrismaClient, companyId: string, input: unknown): Promise<ProductionPdfResult> {
  const kind = "production_pdf";
  const parsed = inputSchema.safeParse(input);
  const number = parsed.success ? commercialNumberFilter("OP", parsed.data.orderReference) : undefined;
  if (!number) {
    return { kind, answer: "Indica el código de la orden de producción (por ejemplo, OP-2026-000003) o su correlativo (0003)." };
  }

  const orders = await database.productionOrder.findMany({
    where: { companyId, number },
    orderBy: { number: "desc" },
    select: { id: true, number: true, targetType: true, productVariantId: true },
  });
  const [order] = orders;
  if (!order) return { kind, answer: "No encontré una orden de producción con ese código o correlativo. Revisa el número de la orden." };
  if (orders.length > 1) {
    return { kind, answer: `Ese correlativo coincide con varias órdenes. Indica el código completo de una de ellas (${orders.map((candidate) => candidate.number).join(", ")}).` };
  }
  if (order.targetType !== "PRODUCT" || !order.productVariantId) {
    return { kind, answer: `La orden ${order.number} no tiene hoja de producción por talla en PDF. Este formato está disponible para órdenes de producto terminado con variante.` };
  }

  return {
    kind,
    answer: `La hoja de producción de la orden ${order.number} está disponible para descargar.`,
    document: { id: order.id, number: order.number },
  };
}

export function isProductionPdfResult(result: unknown): result is ProductionPdfResult {
  return typeof result === "object" && result !== null && "kind" in result && result.kind === "production_pdf";
}
