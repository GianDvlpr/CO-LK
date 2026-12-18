import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const orderReferenceSchema = z.preprocess(
  (value) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value,
  z.string().trim().min(1).max(120),
);

export function orderNumberFilter(reference: string): Prisma.SalesOrderWhereInput["number"] {
  return commercialNumberFilter("PED", reference);
}

export function commercialNumberFilter(prefix: "PED" | "COT" | "OP", reference: string) {
  const match = /^(PED|COT|OP)-(\d{4})-(\d{1,12})$/i.exec(reference);
  if (match && match[1].toUpperCase() !== prefix) return undefined;
  const digits = match?.[3] ?? reference;
  if (!/^\d{1,12}$/.test(digits)) return undefined;
  const serial = digits.replace(/^0+(?=\d)/, "").padStart(6, "0");
  return match ? `${prefix}-${match[2]}-${serial}` : { startsWith: `${prefix}-`, endsWith: `-${serial}` };
}
