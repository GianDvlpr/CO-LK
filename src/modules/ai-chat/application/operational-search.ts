import { Prisma, ProductionOrderStatus, QuotationStatus, SalesOrderStatus, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AiToolDefinition } from "@/modules/ai-chat/domain/types";
import { orderNumberFilter } from "@/modules/ai-chat/application/order-reference";

export const operationalReadPermissions = {
  search_orders: "orders.read",
  search_quotations: "quotations.read",
  search_production: "production.read",
} as const;

type OperationalTool = keyof typeof operationalReadPermissions;

export function isOperationalTool(name: string): name is OperationalTool {
  return Object.hasOwn(operationalReadPermissions, name);
}

const options = {
  search_orders: {
    statuses: ["PENDING", "UNASSIGNED_PRODUCTION", ...Object.values(SalesOrderStatus)],
    description: "Busca pedidos por cliente, código PED, estado y fecha del pedido. PENDING incluye borradores, confirmados, en producción y listos. Para pedidos por producir con líneas sin asignar, usa UNASSIGNED_PRODUCTION. Para pedidos listos para despacho usa READY.",
  },
  search_quotations: {
    statuses: ["PENDING", "AWAITING_APPROVAL", ...Object.values(QuotationStatus)],
    description: "Busca cotizaciones por cliente, código COT, estado y fecha de emisión. PENDING incluye borradores, enviadas y aprobadas sin convertir que siguen vigentes. Para pendientes de aprobación usa AWAITING_APPROVAL, que solo incluye enviadas vigentes.",
  },
  search_production: {
    statuses: ["PENDING", ...Object.values(ProductionOrderStatus)],
    description: "Busca órdenes de producción por cliente de un pedido vinculado, código OP o PED asociado, estado y fecha programada. PENDING incluye órdenes en borrador, liberadas y en curso. Usa IN_PROGRESS si se pide específicamente lo que está en curso.",
  },
} as const;

const optionalText = z.string().trim().max(160).nullish().transform((value) => value || undefined);
const optionalDate = z.iso.date().nullish().transform((value) => value ?? undefined);
const filtersSchema = z.object({
  customer: optionalText,
  code: optionalText,
  status: optionalText,
  dateFrom: optionalDate,
  dateTo: optionalDate,
  limit: z.coerce.number().int().min(1).max(20).nullish().transform((value) => value ?? 10),
}).refine((value) => !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo, {
  path: ["dateTo"],
  message: "La fecha final debe ser igual o posterior a la inicial.",
});

export const operationalSearchTools: AiToolDefinition[] = (Object.keys(options) as OperationalTool[]).map((name) => ({
  name,
  description: options[name].description,
  inputSchema: {
    type: "object",
    properties: {
      customer: { type: "string", description: "Nombre parcial o código del cliente, por ejemplo Jaguar o CLI-000073." },
      code: { type: "string", description: "Código completo del registro o del pedido asociado en Producción." },
      status: { type: "string", enum: options[name].statuses },
      dateFrom: { type: "string", format: "date", description: "Fecha inicial inclusiva." },
      dateTo: { type: "string", format: "date", description: "Fecha final inclusiva." },
      limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
    },
    additionalProperties: false,
  },
}));

const customerSelect = { code: true, name: true } as const;

function dateText(date: Date | null) {
  return date?.toISOString().slice(0, 10) ?? null;
}

export async function searchOperations(database: PrismaClient, companyId: string, name: OperationalTool, rawInput: unknown) {
  const filters = filtersSchema.parse(rawInput);
  const { status } = z.object({ status: z.enum(options[name].statuses).optional() }).parse({ status: filters.status?.toUpperCase() });
  const code = filters.code?.toUpperCase();
  const dateRange = filters.dateFrom || filters.dateTo ? {
    gte: filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`) : undefined,
    lte: filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`) : undefined,
  } : undefined;
  let customer: { id: string; code: string; name: string } | undefined;
  if (filters.customer) {
    const query = filters.customer;
    const exact = [{ code: { equals: query, mode: "insensitive" } }, { name: { equals: query, mode: "insensitive" } }] satisfies Prisma.CustomerWhereInput[];
    let matches = await database.customer.findMany({
      where: { companyId, OR: exact },
      select: { id: true, ...customerSelect },
      orderBy: { code: "asc" },
      take: 6,
    });
    if (!matches.length) {
      matches = await database.customer.findMany({
        where: { companyId, name: { contains: query, mode: "insensitive" } },
        select: { id: true, ...customerSelect },
        orderBy: { code: "asc" },
        take: 6,
      });
    }
    if (matches.length !== 1) {
      return {
        filters,
        customerResolution: matches.length ? "AMBIGUOUS" : "NOT_FOUND",
        candidates: matches.slice(0, 5).map(({ code, name }) => ({ code, name })),
      };
    }
    customer = matches[0];
  }
  const result = <T>(total: number, items: T[]) => ({
    filters: { ...filters, status },
    customer: customer ? { code: customer.code, name: customer.name } : undefined,
    total,
    shown: items.length,
    items,
  });

  if (name === "search_orders") {
    const unassigned = status === "UNASSIGNED_PRODUCTION";
    const where: Prisma.SalesOrderWhereInput = {
      companyId, customerId: customer?.id, number: code ? orderNumberFilter(code) ?? code : undefined, requestedAt: dateRange,
      status: status === "PENDING" ? { notIn: ["CANCELLED", "DISPATCHED"] }
        : unassigned ? { in: ["CONFIRMED", "IN_PRODUCTION"] } : status as SalesOrderStatus | undefined,
      ...(unassigned ? { fulfillment: "TO_PRODUCE", lines: { some: { productionOrderId: null } } } : {}),
    };
    const [total, records] = await Promise.all([
      database.salesOrder.count({ where }),
      database.salesOrder.findMany({ where, orderBy: [{ requestedAt: "desc" }, { number: "desc" }], take: filters.limit,
        select: { number: true, status: true, fulfillment: true, requestedAt: true, promisedAt: true, customer: { select: customerSelect } } }),
    ]);
    return result(total, records.map((record) => ({ ...record, requestedAt: dateText(record.requestedAt), promisedAt: dateText(record.promisedAt) })));
  }

  if (name === "search_quotations") {
    const pending = status === "PENDING" || status === "AWAITING_APPROVAL";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const where: Prisma.QuotationWhereInput = {
      companyId, customerId: customer?.id, number: code, issueDate: dateRange,
      status: status === "PENDING" ? { in: ["DRAFT", "SENT", "APPROVED"] }
        : status === "AWAITING_APPROVAL" ? "SENT" : status as QuotationStatus | undefined,
      ...(pending ? { validUntil: { gte: new Date(`${today}T00:00:00.000Z`) }, salesOrderId: null } : {}),
    };
    const [total, records] = await Promise.all([
      database.quotation.count({ where }),
      database.quotation.findMany({ where, orderBy: [{ issueDate: "desc" }, { number: "desc" }], take: filters.limit,
        select: { number: true, status: true, issueDate: true, validUntil: true, customer: { select: customerSelect } } }),
    ]);
    return result(total, records.map((record) => ({ ...record, issueDate: dateText(record.issueDate), validUntil: dateText(record.validUntil) })));
  }

  const linkedOrder = { companyId, customerId: customer?.id, number: code?.startsWith("PED-") ? code : undefined };
  const where: Prisma.ProductionOrderWhereInput = {
    companyId, number: code?.startsWith("PED-") ? undefined : code, plannedAt: dateRange,
    status: status === "PENDING" ? { notIn: ["COMPLETED", "CANCELLED"] } : status as ProductionOrderStatus | undefined,
    ...(customer || linkedOrder.number ? { salesOrders: { some: { salesOrder: linkedOrder } } } : {}),
  };
  const [total, records] = await Promise.all([
    database.productionOrder.count({ where }),
    database.productionOrder.findMany({ where, orderBy: [{ createdAt: "desc" }, { number: "desc" }], take: filters.limit,
      select: {
        number: true, status: true, plannedAt: true, plannedQuantity: true, producedQuantity: true,
        salesOrders: { where: { salesOrder: linkedOrder }, take: 10, select: { salesOrder: { select: { number: true, customer: { select: customerSelect } } } } },
      } }),
  ]);
  return result(total, records.map(({ salesOrders, ...record }) => ({
    ...record,
    plannedAt: dateText(record.plannedAt),
    plannedQuantity: record.plannedQuantity.toString(),
    producedQuantity: record.producedQuantity.toString(),
    linkedOrders: salesOrders.map((link) => link.salesOrder),
  })));
}
