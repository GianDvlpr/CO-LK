import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { orderNumberFilter, orderReferenceSchema } from "@/modules/ai-chat/application/order-reference";
import type { AiOrderConfirmation } from "@/modules/ai-chat/domain/types";

const schema = z.object({ orderReference: orderReferenceSchema });
type Result = { kind: "order_confirmation"; ready: false; issues: string[] }
  | { kind: "order_confirmation"; ready: true; draft: AiOrderConfirmation };

function invalid(issue: string): Result {
  return { kind: "order_confirmation", ready: false, issues: [issue] };
}

export async function prepareOrderConfirmation(database: PrismaClient, companyId: string, rawInput: unknown): Promise<Result> {
  const input = schema.safeParse(rawInput);
  const number = input.success ? orderNumberFilter(input.data.orderReference) : undefined;
  if (!number) return invalid("Indica el código o correlativo del pedido, por ejemplo PED-2026-000003 o 0003.");
  const matches = await database.salesOrder.findMany({
    where: { companyId, number },
    select: { id: true, number: true, status: true, fulfillment: true, updatedAt: true, customer: { select: { name: true, code: true } }, lines: { select: { quantity: true } } },
    orderBy: { number: "desc" },
    take: 5,
  });
  if (!matches.length) return invalid("No encontré un pedido con ese código o correlativo.");
  if (matches.length > 1) return invalid(`El correlativo coincide con varios pedidos (${matches.map((order) => order.number).join(", ")}). Indica el código completo.`);
  const order = matches[0];
  if (order.status !== "DRAFT") {
    const state = { CONFIRMED: "confirmado", IN_PRODUCTION: "en producción", READY: "listo para despacho", DISPATCHED: "despachado", CANCELLED: "cancelado" }[order.status];
    return invalid(`El pedido ${order.number} ya está ${state}. Solo se pueden confirmar pedidos en borrador.`);
  }
  if (!order.lines.length) return invalid(`El pedido ${order.number} no tiene líneas. Agrégalas antes de confirmarlo.`);
  const totalPairs = order.lines.reduce((total, line) => total.add(line.quantity.toString()), new Decimal(0));
  return { kind: "order_confirmation", ready: true, draft: {
    id: order.id, number: order.number, customer: order.customer, fulfillment: order.fulfillment,
    totalPairs: totalPairs.toString(), updatedAt: order.updatedAt.toISOString(),
  } };
}

export function isReadyOrderConfirmation(value: unknown): value is Extract<Result, { ready: true }> {
  const result = value as Result | undefined;
  return result?.kind === "order_confirmation" && result.ready === true;
}
