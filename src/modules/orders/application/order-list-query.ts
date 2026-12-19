import type { Prisma } from "@prisma/client";
import { commercialNumberFilter } from "@/lib/format/commercial-number";
import type { OrderListFilters } from "@/modules/orders/domain/order-list-filters";

export const latestOrderSort = [{ requestedAt: "desc" }, { number: "desc" }] satisfies Prisma.SalesOrderOrderByWithRelationInput[];

export function orderListWhere(companyId: string, filters: OrderListFilters, customerId?: string): Prisma.SalesOrderWhereInput {
  const { status, dateFrom, dateTo } = filters;
  const code = filters.code?.toUpperCase();
  const unassigned = status === "UNASSIGNED_PRODUCTION";
  return {
    companyId,
    customerId,
    ...(!customerId && filters.customer ? { customer: { code: filters.customer } } : {}),
    number: code ? commercialNumberFilter("PED", code) ?? code : undefined,
    requestedAt: dateFrom || dateTo ? {
      gte: dateFrom ? new Date(`${dateFrom}T00:00:00.000Z`) : undefined,
      lte: dateTo ? new Date(`${dateTo}T23:59:59.999Z`) : undefined,
    } : undefined,
    status: status === "PENDING" ? { notIn: ["CANCELLED", "DISPATCHED"] }
      : unassigned ? { in: ["CONFIRMED", "IN_PRODUCTION"] } : status,
    ...(unassigned ? { fulfillment: "TO_PRODUCE", lines: { some: { productionOrderId: null } } } : {}),
  };
}
