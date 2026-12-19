import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { commercialNumberFilter } from "@/lib/format/commercial-number";

export { commercialNumberFilter };

export const orderReferenceSchema = z.preprocess(
  (value) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value,
  z.string().trim().min(1).max(120),
);

export function orderNumberFilter(reference: string): Prisma.SalesOrderWhereInput["number"] {
  return commercialNumberFilter("PED", reference);
}
