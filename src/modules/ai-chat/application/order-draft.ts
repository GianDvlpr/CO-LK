import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prepareQuotationDraft, prepareQuotationSchema } from "@/modules/ai-chat/application/quotation-draft";
import type { AiOrderDraft } from "@/modules/ai-chat/domain/types";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function normalizeFulfillment(value: unknown) {
  if (value === null || value === undefined || value === "") return "TO_PRODUCE";
  if (typeof value !== "string") return value;
  const key = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (key === "TOPRODUCE" || key === "PARAPRODUCIR" || key === "PRODUCCION") return "TO_PRODUCE";
  if (key === "FROMSTOCK" || key === "DESDESTOCK" || key === "STOCK") return "FROM_STOCK";
  return value;
}

const optionalDate = z.preprocess(
  (value) => value === null || value === "" ? undefined : value,
  z.string().regex(isoDate).optional(),
);

export const prepareOrderSchema = prepareQuotationSchema
  .pick({ customerName: true, matrixCode: true, priceTier: true, lines: true })
  .extend({
    requestedAt: optionalDate,
    promisedAt: optionalDate,
    fulfillment: z.preprocess(normalizeFulfillment, z.enum(["FROM_STOCK", "TO_PRODUCE"]).default("TO_PRODUCE")),
  });

type OrderPreparationResult = {
  kind: "order_preview";
  ready: boolean;
  issues: string[];
  draft?: AiOrderDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function invalid(issues: string[], candidates?: Record<string, unknown>): OrderPreparationResult {
  return {
    kind: "order_preview",
    ready: false,
    issues,
    candidates,
    instruction: "Explica únicamente los problemas necesarios. No afirmes que existe un pedido creado.",
  };
}

export async function prepareOrderDraft(database: PrismaClient, companyId: string, rawInput: unknown, userMessage = ""): Promise<OrderPreparationResult> {
  const input = prepareOrderSchema.parse(rawInput);
  const quotation = await prepareQuotationDraft(database, companyId, {
    customerName: input.customerName,
    matrixCode: input.matrixCode,
    priceTier: input.priceTier,
    lines: input.lines,
  }, userMessage);
  if (!quotation.ready || !quotation.draft) return invalid(quotation.issues, quotation.candidates);

  const requestedAt = input.requestedAt ?? quotation.draft.issueDate;
  if (input.promisedAt && input.promisedAt < requestedAt) {
    return invalid(["La fecha prometida no puede ser anterior a la fecha del pedido."]);
  }

  const draft: AiOrderDraft = {
    customer: quotation.draft.customer,
    product: quotation.draft.product,
    requestedAt,
    promisedAt: input.promisedAt,
    fulfillment: input.fulfillment,
    currency: { code: quotation.draft.currency.code, symbol: quotation.draft.currency.symbol },
    lines: quotation.draft.lines,
    total: quotation.draft.totals.subtotal,
  };
  return {
    kind: "order_preview",
    ready: true,
    issues: [],
    draft,
    instruction: "Presenta una vista previa breve. Indica que todavía no se creó nada y que el usuario debe confirmar en la interfaz.",
  };
}

export function isReadyOrderPreparation(value: unknown): value is OrderPreparationResult & { ready: true; draft: AiOrderDraft } {
  return Boolean(value && typeof value === "object" && (value as OrderPreparationResult).kind === "order_preview" && (value as OrderPreparationResult).ready && (value as OrderPreparationResult).draft);
}
