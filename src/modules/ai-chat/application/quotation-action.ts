import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { commercialNumberFilter, orderReferenceSchema } from "@/modules/ai-chat/application/order-reference";
import type { AiQuotationAction } from "@/modules/ai-chat/domain/types";
import { convertedOrderUnitPrice, effectiveQuotationStatus, quotationTotals } from "@/modules/quotations/domain/quotation-calculations";

const schema = z.object({ quotationReference: orderReferenceSchema });
type Action = AiQuotationAction["action"];
type Result = { kind: "quotation_action"; ready: false; issues: string[] }
  | { kind: "quotation_action"; ready: true; draft: AiQuotationAction };

export function quotationActionForTool(name: string): Action | undefined {
  if (name === "prepare_quotation_approval") return "approve";
  if (name === "prepare_quotation_conversion") return "convert";
}

function invalid(issue: string): Result {
  return { kind: "quotation_action", ready: false, issues: [issue] };
}

export async function prepareQuotationAction(db: PrismaClient, companyId: string, action: Action, input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  const number = parsed.success ? commercialNumberFilter("COT", parsed.data.quotationReference) : undefined;
  if (!number) return invalid("Indica el código o correlativo de la cotización, por ejemplo COT-2026-000003 o 0003.");
  const matches = await db.quotation.findMany({
    where: { companyId, number },
    orderBy: { number: "desc" },
    take: 5,
    select: {
      id: true, number: true, status: true, validUntil: true, updatedAt: true,
      exchangeRate: true, discountRate: true, taxRate: true, salesOrder: { select: { number: true } },
      currency: { select: { code: true } }, customer: { select: { code: true, name: true } },
      lines: { select: { quantity: true, unitPrice: true, productVariant: { select: { sku: true, active: true, product: { select: { active: true } } } } } },
    },
  });
  if (!matches.length) return invalid("No encontré una cotización con ese código o correlativo.");
  if (matches.length > 1) return invalid(`El correlativo coincide con varias cotizaciones (${matches.map(({ number }) => number).join(", ")}). Indica el código completo.`);
  const quote = matches[0];
  if (quote.salesOrder) return invalid(`La cotización ${quote.number} ya se convirtió en el pedido ${quote.salesOrder.number}.`);
  if (effectiveQuotationStatus(quote.status, quote.validUntil) === "EXPIRED") return invalid(`La cotización ${quote.number} está vencida.`);
  if (action === "approve" && quote.status !== "DRAFT" && quote.status !== "SENT") {
    return invalid(`La cotización ${quote.number} solo puede aprobarse si está en borrador o enviada.`);
  }
  if (action === "convert" && quote.status !== "APPROVED") return invalid(`Aprueba primero la cotización ${quote.number}. Después podrás convertirla en pedido.`);
  if (quote.status !== "DRAFT" && quote.status !== "SENT" && quote.status !== "APPROVED") return invalid("La cotización no admite esta acción.");
  if (action === "convert" && quote.lines.some(({ productVariant }) => !productVariant.active || !productVariant.product.active)) {
    return invalid("Algún producto de la cotización ya no está activo.");
  }
  const lines = quote.lines.map((line) => ({
    sku: line.productVariant.sku,
    quantity: line.quantity.toString(),
    unitPrice: action === "convert"
      ? convertedOrderUnitPrice(line.unitPrice.toString(), quote.exchangeRate.toString(), quote.discountRate.toString()).toFixed(5)
      : line.unitPrice.toFixed(5),
  }));
  const total = action === "convert"
    ? lines.reduce((sum, line) => sum.add(new Decimal(line.quantity).mul(line.unitPrice)), new Decimal(0)).toFixed(2)
    : quotationTotals(lines, quote.discountRate.toString(), quote.taxRate.toString(), quote.exchangeRate.toString()).total.toFixed(2);
  return { kind: "quotation_action", ready: true, draft: {
    id: quote.id, number: quote.number, action, status: quote.status, customer: quote.customer,
    validUntil: quote.validUntil.toISOString().slice(0, 10), updatedAt: quote.updatedAt.toISOString(),
    currencyCode: action === "convert" ? "PEN" : quote.currency.code, total, lines,
  } };
}

export function isReadyQuotationAction(value: unknown): value is Extract<Result, { ready: true }> {
  const result = value as Result | undefined;
  return result?.kind === "quotation_action" && result.ready === true;
}
