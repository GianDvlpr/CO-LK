import { z } from "zod";

export const orderListStatuses = ["PENDING", "UNASSIGNED_PRODUCTION", "DRAFT", "CONFIRMED", "IN_PRODUCTION", "READY", "DISPATCHED", "CANCELLED"] as const;

export const orderListFiltersSchema = z.object({
  customer: z.string().trim().min(1).max(160).optional(),
  code: z.string().trim().min(1).max(160).optional(),
  status: z.enum(orderListStatuses).optional(),
  dateFrom: z.iso.date().optional(),
  dateTo: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
}).refine(({ dateFrom, dateTo }) => !dateFrom || !dateTo || dateFrom <= dateTo, { path: ["dateTo"] });

export type OrderListFilters = z.output<typeof orderListFiltersSchema>;

export function orderListQuery(filters: OrderListFilters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}
