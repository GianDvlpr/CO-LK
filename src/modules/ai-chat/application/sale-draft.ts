import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { productVariantColorLabel } from "@/modules/products/domain/product-sku";
import { saleTotals } from "@/modules/sales/domain/sale-calculations";
import type { AiSaleDraft } from "@/modules/ai-chat/domain/types";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const optionalDate = z.preprocess(
  (value) => value === null || value === "" ? undefined : value,
  z.string().regex(isoDate).optional(),
);

function normalizedEnum(value: unknown, aliases: Record<string, string>) {
  if (typeof value !== "string") return value;
  const normalized = key(value);
  return aliases[normalized] ?? value.toUpperCase();
}

export const prepareSaleSchema = z.object({
  orderReferences: z.preprocess(
    (value) => typeof value === "string" ? [value] : value,
    z.array(z.string().trim().min(2).max(120)).min(1).max(20),
  ),
  documentType: z.preprocess(
    (value) => normalizedEnum(value, { FACTURA: "INVOICE", BOLETA: "RECEIPT", NOTADEVENTA: "SALE_NOTE", NOTAVENTA: "SALE_NOTE", OTRO: "OTHER" }),
    z.enum(["INVOICE", "RECEIPT", "SALE_NOTE", "OTHER"]).default("SALE_NOTE"),
  ),
  currencyCode: z.string().trim().length(3).optional(),
  issueDate: optionalDate,
  dueDate: optionalDate,
  discountRate: z.coerce.number().min(0).max(100).default(0),
  paymentMethod: z.preprocess(
    (value) => normalizedEnum(value, { EFECTIVO: "CASH", TRANSFERENCIA: "TRANSFER", TARJETA: "CARD", CREDITO: "CREDIT", OTRO: "OTHER" }),
    z.enum(["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"]).default("CREDIT"),
  ),
});

type SalePreparationResult = {
  kind: "sale_preview";
  ready: boolean;
  issues: string[];
  draft?: AiSaleDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function invalid(issues: string[], candidates?: Record<string, unknown>): SalePreparationResult {
  return {
    kind: "sale_preview",
    ready: false,
    issues,
    candidates,
    instruction: "Explica únicamente los datos faltantes o incompatibles. No afirmes que existe una venta creada.",
  };
}

function key(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function limaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function prepareSaleDraft(database: PrismaClient, companyId: string, rawInput: unknown): Promise<SalePreparationResult> {
  const input = prepareSaleSchema.parse(rawInput);
  const selectedOrders = [] as Awaited<ReturnType<typeof findOrders>>;
  for (const reference of input.orderReferences) {
    const candidates = await findOrders(database, companyId, reference);
    const exact = candidates.filter((order) => key(order.number) === key(reference));
    const order = exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : undefined;
    if (!order) {
      return invalid(
        [candidates.length ? `La referencia “${reference}” coincide con varios pedidos despachados. Indica el código completo.` : `No encontré un pedido despachado y sin venta que coincida con “${reference}”.`],
        candidates.length ? { orders: candidates.map((item) => ({ number: item.number, customer: item.customer.name })) } : undefined,
      );
    }
    selectedOrders.push(order);
  }

  if (new Set(selectedOrders.map((order) => order.id)).size !== selectedOrders.length) {
    return invalid(["No repitas el mismo pedido en la venta."]);
  }
  const customerIds = new Set(selectedOrders.map((order) => order.customer.id));
  if (customerIds.size !== 1) return invalid(["Todos los pedidos de una venta deben pertenecer al mismo cliente."]);

  const [company, currencies] = await Promise.all([
    database.company.findUnique({ where: { id: companyId }, select: { igvRate: true } }),
    database.currency.findMany({
      where: { companyId },
      orderBy: [{ isBase: "desc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        symbol: true,
        isBase: true,
        exchangeRates: { orderBy: { rateDate: "desc" }, take: 1, select: { rate: true, rateDate: true } },
      },
    }),
  ]);
  if (!company) return invalid(["No se encontró la configuración tributaria de la empresa."]);
  const currency = input.currencyCode
    ? currencies.find((item) => key(item.code) === key(input.currencyCode!))
    : currencies.find((item) => item.isBase) ?? currencies[0];
  if (!currency) return invalid([input.currencyCode ? `La moneda ${input.currencyCode.toUpperCase()} no está registrada.` : "No existe una moneda activa para preparar la venta."]);
  const exchangeRate = currency.isBase ? new Decimal(1) : new Decimal(currency.exchangeRates[0]?.rate?.toString() ?? 0);
  if (!exchangeRate.greaterThan(0)) return invalid([`La moneda ${currency.code} no tiene un tipo de cambio vigente.`]);

  const issueDate = input.issueDate ?? limaDate();
  if (input.dueDate && input.dueDate < issueDate) return invalid(["La fecha de vencimiento no puede ser anterior a la fecha de emisión."]);

  type PackedLine = NonNullable<(typeof selectedOrders)[number]["pickPackOrder"]>["lines"][number];
  const aggregate = new Map<string, { line: PackedLine; quantity: Decimal; baseValue: Decimal }>();
  for (const order of selectedOrders) {
    const pickPackOrder = order.pickPackOrder;
    if (!pickPackOrder) return invalid([`El pedido ${order.number} no tiene un Pick & Pack despachado.`]);
    for (const line of pickPackOrder.lines) {
      const quantity = new Decimal(line.packedQuantity);
      if (!quantity.greaterThan(0)) continue;
      const variantId = line.salesOrderLine.productVariantId;
      const current = aggregate.get(variantId) ?? { line, quantity: new Decimal(0), baseValue: new Decimal(0) };
      current.quantity = current.quantity.add(quantity);
      current.baseValue = current.baseValue.add(quantity.mul(line.salesOrderLine.unitPrice));
      aggregate.set(variantId, current);
    }
  }
  if (!aggregate.size) return invalid(["Los pedidos seleccionados no tienen cantidades empacadas mayores que cero."]);

  const lines = [...aggregate.values()].map(({ line, quantity, baseValue }) => {
    const variant = line.salesOrderLine.productVariant;
    const baseUnitPrice = baseValue.div(quantity);
    const unitPrice = baseUnitPrice.div(exchangeRate).toDecimalPlaces(5);
    return {
      productVariantId: line.salesOrderLine.productVariantId,
      sku: variant.sku,
      product: variant.product.name,
      size: variant.size.code || variant.size.name,
      colors: productVariantColorLabel(variant.color.name, variant.secondaryColor?.name),
      quantity: quantity.toString(),
      unitPrice: unitPrice.toFixed(5),
    };
  });
  if (lines.some((line) => !new Decimal(line.unitPrice).greaterThan(0))) {
    return invalid(["Algún producto despachado tiene precio unitario cero. Corrige el precio del pedido antes de crear la venta."]);
  }

  const taxRate = new Decimal(company.igvRate.toString());
  const totals = saleTotals(lines, input.discountRate, taxRate, exchangeRate);
  const draft: AiSaleDraft = {
    salesOrders: selectedOrders.map((order) => ({ id: order.id, number: order.number })),
    customer: selectedOrders[0].customer,
    currency: { id: currency.id, code: currency.code, symbol: currency.symbol, exchangeRate: exchangeRate.toString() },
    documentType: input.documentType,
    issueDate,
    dueDate: input.dueDate,
    discountRate: new Decimal(input.discountRate).toString(),
    taxRate: taxRate.toString(),
    paymentMethod: input.paymentMethod,
    lines,
    totals: {
      subtotal: totals.subtotal.toFixed(2),
      tax: totals.tax.toFixed(2),
      total: totals.total.toFixed(2),
      totalPen: totals.totalPen.toFixed(2),
    },
  };
  return {
    kind: "sale_preview",
    ready: true,
    issues: [],
    draft,
    instruction: "Presenta una vista previa breve. Indica que la venta se creará en borrador únicamente al confirmar y que emitirla o enviarla a SUNAT es una acción posterior.",
  };
}

async function findOrders(database: PrismaClient, companyId: string, reference: string) {
  return database.salesOrder.findMany({
    where: {
      companyId,
      status: "DISPATCHED",
      saleLinks: { none: {} },
      pickPackOrder: { is: { status: "DISPATCHED" } },
      OR: [
        { number: { contains: reference, mode: "insensitive" } },
        { customer: { name: { contains: reference, mode: "insensitive" } } },
      ],
    },
    orderBy: { requestedAt: "desc" },
    take: 12,
    select: {
      id: true,
      number: true,
      customer: { select: { id: true, code: true, name: true } },
      pickPackOrder: {
        select: {
          lines: {
            select: {
              packedQuantity: true,
              salesOrderLine: {
                select: {
                  unitPrice: true,
                  productVariantId: true,
                  productVariant: {
                    select: {
                      sku: true,
                      product: { select: { name: true } },
                      size: { select: { code: true, name: true } },
                      color: { select: { name: true } },
                      secondaryColor: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export function isReadySalePreparation(value: unknown): value is SalePreparationResult & { ready: true; draft: AiSaleDraft } {
  return Boolean(value && typeof value === "object" && (value as SalePreparationResult).kind === "sale_preview" && (value as SalePreparationResult).ready && (value as SalePreparationResult).draft);
}
