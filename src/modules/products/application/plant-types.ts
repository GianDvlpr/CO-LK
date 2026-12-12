import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const plantTypeSelect = { id: true, name: true } as const;
export const plantTypeIdsSchema = z.array(z.uuid()).transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]).optional();

export async function plantTypeReferences(tx: Prisma.TransactionClient, companyId: string, ids: string[]) {
  if (!ids.length) return [];
  const types = await tx.plantType.findMany({ where: { companyId, id: { in: ids } }, select: { id: true } });
  if (types.length !== ids.length) throw new Error("PRODUCT_INVALID_PLANT_TYPE");
  return types;
}
