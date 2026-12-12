import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { productWriteError } from "@/modules/products/application/product-write-error";
import { plantTypeSelect } from "@/modules/products/application/plant-types";
import { normalizePlantTypeName } from "@/modules/products/domain/plant-types";
import { buildGroupedSizeCode, footwearSizeGroups, groupedSizeSortOrder, maximumSizeNumber, minimumSizeNumber } from "@/modules/products/domain/size-groups";

const createSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SIZE"), group: z.enum(footwearSizeGroups), numericValue: z.number().int().min(minimumSizeNumber).max(maximumSizeNumber) }),
  z.object({
    type: z.literal("PLANT_TYPE"),
    name: z.string().trim().min(1).max(80).refine((name) => !name.includes(";") && Boolean(normalizePlantTypeName(name)))
      .transform((name) => name.replace(/\s+/g, " ")),
  }),
  z.object({
    type: z.literal("COLOR"),
    code: z.string().trim().min(1).max(30).transform((code) => code.toUpperCase()),
    name: z.string().trim().min(1).max(80),
    hex: z.string().trim().regex(/^(#[0-9A-Fa-f]{6})?$/).optional().transform((value) => value || undefined),
  }),
]);

export function sizeOptions(companyId: string) {
  return prisma.size.findMany({
    where: { companyId },
    orderBy: [{ group: "asc" }, { numericValue: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { variants: true } } },
  });
}

export function colorOptions(companyId: string) {
  return prisma.color.findMany({ where: { companyId }, orderBy: { name: "asc" } });
}

export function plantTypeOptions(companyId: string) {
  return prisma.plantType.findMany({ where: { companyId }, orderBy: { name: "asc" }, select: plantTypeSelect });
}

export async function createProductOption(request: Request, permission: "catalogs.manage" | "products.create") {
  try {
    requireSameOrigin(request);
    const { companyId, id: userId } = await requirePermission(permission);
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "La talla, el color o el tipo de planta contiene datos inválidos.", 400);
    const data = parsed.data;
    const result = await prisma.$transaction(async (tx) => {
      const option = data.type === "SIZE" ? await tx.size.create({ data: {
        companyId,
        code: buildGroupedSizeCode(data.group, data.numericValue),
        name: String(data.numericValue),
        group: data.group,
        numericValue: data.numericValue,
        sortOrder: groupedSizeSortOrder(data.group, data.numericValue),
      } }) : data.type === "COLOR" ? await tx.color.create({ data: { companyId, code: data.code, name: data.name, hex: data.hex } })
        : await tx.plantType.create({
          data: { companyId, name: data.name, normalizedName: normalizePlantTypeName(data.name) },
          select: plantTypeSelect,
        });
      await tx.auditLog.create({ data: {
        companyId, userId, module: "catalogs", entity: { SIZE: "Size", COLOR: "Color", PLANT_TYPE: "PlantType" }[data.type],
        entityId: option.id, action: "CREATE", afterData: { ...data, code: "code" in option && typeof option.code === "string" ? option.code : undefined },
      } });
      await tx.outboxEvent.create({ data: {
        companyId, topic: `private-company-${companyId}`, eventName: "catalog.created.v1",
        aggregateId: option.id, payload: { catalogType: data.type, id: option.id },
      } });
      return option;
    });
    return apiSuccess(result, 201);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return apiError("PRODUCT_OPTION_DUPLICATE", "Ya existe una talla, un color o un tipo de planta con esos datos.", 409);
    }
    throw error;
  }
}

export async function deleteProductSize(request: Request, id: string, permission: "catalogs.manage" | "products.update") {
  try {
    requireSameOrigin(request);
    const { companyId, id: userId } = await requirePermission(permission);
    if (!z.uuid().safeParse(id).success) return apiError("SIZE_NOT_FOUND", "La talla no existe.", 404);
    const where = { id, companyId, group: { not: "STANDARD" as const } };
    const result = await prisma.$transaction(async (tx) => {
      const size = await tx.size.findFirst({ where, select: { code: true, group: true } });
      if (!size) return "missing";
      const deleted = await tx.size.deleteMany({ where: { ...where, variants: { none: {} } } });
      if (!deleted.count) return "in-use";
      await tx.auditLog.create({ data: {
        companyId, userId, module: "catalogs", entity: "Size", entityId: id, action: "DELETE", beforeData: size,
      } });
      await tx.outboxEvent.create({ data: {
        companyId, topic: `private-company-${companyId}`, eventName: "catalog.deleted.v1",
        aggregateId: id, payload: { catalogType: "SIZE", id },
      } });
      return "deleted";
    });
    if (result === "missing") return apiError("SIZE_NOT_FOUND", "La talla no existe.", 404);
    if (result === "in-use") return apiError("SIZE_IN_USE", "La talla ya se usa en una variante.", 409);
    return apiSuccess({ id });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return apiError("SIZE_IN_USE", "La talla ya se usa en una variante.", 409);
    }
    return productWriteError(error, "update");
  }
}
