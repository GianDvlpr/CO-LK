import { Prisma } from "@prisma/client";
import { productPriceFields } from "@/modules/products/application/price-schema";
import { productWriteError } from "@/modules/products/application/product-write-error";
import { productMaterialSchema } from "@/modules/products/application/material-schema";
import { z } from "zod";
import { destroyInventoryImage, destroyProductImage } from "@/lib/cloudinary/server";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import {
  countInventoryItemReferences,
  countVariantReferences,
  hasBlockingReferences,
} from "@/modules/products/application/product-removal";
import { buildProductSku, normalizeMatrixCode, productVariantColorLabel } from "@/modules/products/domain/product-sku";
import { footwearSizeGroups } from "@/modules/products/domain/size-groups";
import { productSizeGroups } from "@/modules/products/domain/variant-combinations";
import { plantTypeIdsSchema, plantTypeReferences } from "@/modules/products/application/plant-types";

export const runtime = "nodejs";

const schema = z.object({
  ...productPriceFields,
  matrixCode: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).nullish(),
  material: productMaterialSchema.nullable().optional(),
  plantTypeIds: plantTypeIdsSchema,
  sizeGroup: z.enum([...footwearSizeGroups, "STANDARD"]).optional(),
  active: z.boolean(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "El producto contiene datos inválidos.", 400);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    const matrixCode = normalizeMatrixCode(parsed.data.matrixCode);
    if (!matrixCode) return apiError("PRODUCT_INVALID_MATRIX", "El código de matriz no es válido.", 422);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id}::uuid AND company_id = ${user.companyId}::uuid FOR UPDATE`;
      const product = await tx.product.findFirst({
        where: { id, companyId: user.companyId },
        include: { plantTypes: { select: { id: true } }, variants: { include: { size: true, color: true, secondaryColor: true, inventoryItem: true } } },
      });
      if (!product) return null;
      const activeChanged = product.active !== parsed.data.active;
      const { sizeGroup, plantTypeIds, ...details } = parsed.data;
      const types = plantTypeIds === undefined ? undefined : await plantTypeReferences(tx, user.companyId, plantTypeIds);
      const groups = productSizeGroups(product.variants.map(({ size }) => size), product.sizeGroup);
      if (groups.length > 1 && sizeGroup && sizeGroup !== product.sizeGroup) throw new Error("PRODUCT_MULTIPLE_SIZE_GROUPS");
      const sizeGroupChanged = groups.length === 1 && sizeGroup !== undefined && groups[0] !== sizeGroup;
      if (sizeGroupChanged && sizeGroup === "STANDARD") throw new Error("PRODUCT_STANDARD_GROUP_LOCKED");
      const numericSizes = [...new Set(product.variants.map((variant) => variant.size.numericValue))];
      if (sizeGroupChanged && numericSizes.some((value) => value === null)) throw new Error("PRODUCT_SIZE_GROUP_REQUIRES_NUMERIC_SIZES");
      const targetSizes = sizeGroupChanged
        ? await tx.size.findMany({ where: { companyId: user.companyId, group: sizeGroup, numericValue: { in: numericSizes.filter((value): value is number => value !== null) } } })
        : [];
      if (sizeGroupChanged && targetSizes.length !== numericSizes.length) throw new Error("PRODUCT_SIZE_GROUP_INCOMPLETE");
      const targetSizeByNumber = new Map(targetSizes.map((size) => [size.numericValue, size]));
      const material = parsed.data.material ?? null;
      const value = await tx.product.update({ where: { id }, data: {
        ...details, ...(sizeGroupChanged ? { sizeGroup } : {}), material,
        matrixCode, description: details.description || null, ...(types ? { plantTypes: { set: types } } : {}),
      } });
      const nextActive = activeChanged ? parsed.data.active : undefined;
      for (const variant of product.variants) {
        const effectiveSize = sizeGroupChanged ? targetSizeByNumber.get(variant.size.numericValue) : variant.size;
        if (!effectiveSize) throw new Error("PRODUCT_SIZE_GROUP_INCOMPLETE");
        const sku = buildProductSku({ matrixCode, primaryColorCode: variant.color.code, secondaryColorCode: variant.secondaryColor?.code, sizeCode: effectiveSize.code, insertCode: variant.insertCode, heelPolished: variant.heelPolished, presentationCode: variant.presentationCode });
        const colorLabel = productVariantColorLabel(variant.color.name, variant.secondaryColor?.name);
        if (variant.inventoryItem.type === "FINISHED_PRODUCT") {
          const inventoryName = variant.displayName ?? `${parsed.data.name} · ${effectiveSize.name} · ${colorLabel}`;
          const inventoryChanged = variant.inventoryItem.code !== sku || variant.inventoryItem.name !== inventoryName || variant.inventoryItem.componentMaterial !== material || (nextActive !== undefined && variant.inventoryItem.active !== nextActive);
          if (inventoryChanged) await tx.inventoryItem.update({ where: { id: variant.inventoryItemId }, data: { code: sku, name: inventoryName, componentMaterial: material, ...(nextActive !== undefined ? { active: nextActive } : {}) } });
        }
        const variantChanged = variant.sizeId !== effectiveSize.id || variant.sku !== sku || (nextActive !== undefined && variant.active !== nextActive);
        if (variantChanged) await tx.productVariant.update({ where: { id: variant.id }, data: { sizeId: effectiveSize.id, sku, ...(nextActive !== undefined ? { active: nextActive } : {}) } });
      }
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, entity: "Product", entityId: id, action: "UPDATE", beforeData: { wholesalePrice: product.wholesalePrice?.toString(), semiWholesalePrice: product.semiWholesalePrice?.toString(), retailPrice: product.retailPrice?.toString(), name: product.name, matrixCode: product.matrixCode, description: product.description, material: product.material, plantTypeIds: product.plantTypes.map(({ id }) => id), sizeGroup: product.sizeGroup, active: product.active }, afterData: { ...parsed.data, material: parsed.data.material ?? null, matrixCode } } });
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 60_000 });
    if (!updated) return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    return apiSuccess(updated);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Error && error.message === "PRODUCT_INVALID_PLANT_TYPE") return apiError(error.message, "Algún tipo de planta no pertenece al catálogo de la empresa.", 422);
    if (error instanceof Error && error.message === "PRODUCT_MULTIPLE_SIZE_GROUPS") return apiError("PRODUCT_MULTIPLE_SIZE_GROUPS", "El producto ya tiene varios grupos de tallas.", 422);
    if (error instanceof Error && error.message === "PRODUCT_STANDARD_GROUP_LOCKED") return apiError("PRODUCT_STANDARD_GROUP_LOCKED", "Un producto agrupado no puede volver a Estándar.", 422);
    if (error instanceof Error && error.message === "PRODUCT_SIZE_GROUP_REQUIRES_NUMERIC_SIZES") return apiError("PRODUCT_SIZE_GROUP_REQUIRES_NUMERIC_SIZES", "Este producto contiene una talla sin número y no puede reclasificarse automáticamente.", 422);
    if (error instanceof Error && error.message === "PRODUCT_SIZE_GROUP_INCOMPLETE") return apiError("PRODUCT_SIZE_GROUP_INCOMPLETE", "El grupo elegido no contiene todas las tallas numéricas actuales del producto.", 422);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("PRODUCT_DUPLICATE", "El código de matriz o uno de los SKU generados ya existe.", 409);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return apiError("PRODUCT_UPDATE_CONFLICT", "El producto cambió mientras lo editabas. Actualiza la lista y vuelve a intentarlo.", 409);
    return productWriteError(error, "update");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id}::uuid AND company_id = ${user.companyId}::uuid FOR UPDATE`;
      const product = await tx.product.findFirst({
        where: { id, companyId: user.companyId },
        select: {
          id: true,
          code: true,
          name: true,
          images: { select: { publicId: true } },
          variants: {
            select: {
              id: true,
              inventoryItemId: true,
              inventoryItem: { select: { type: true, images: { select: { publicId: true } } } },
            },
          },
        },
      });
      if (!product) return { kind: "missing" as const };

      const variantIds = product.variants.map((variant) => variant.id);
      const itemIds = product.variants.map((variant) => variant.inventoryItemId);
      const [recipeCount, variantReferences, itemReferences] = await Promise.all([
        tx.recipe.count({ where: { productId: id } }),
        countVariantReferences(tx, variantIds),
        countInventoryItemReferences(tx, itemIds),
      ]);
      if (hasBlockingReferences([recipeCount, ...variantReferences, ...itemReferences])) return { kind: "in-use" as const };

      const ownedItems = product.variants.filter((variant) => variant.inventoryItem.type === "FINISHED_PRODUCT");
      await tx.product.delete({ where: { id } });
      if (ownedItems.length) await tx.inventoryItem.deleteMany({ where: { companyId: user.companyId, id: { in: ownedItems.map((variant) => variant.inventoryItemId) } } });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "products", entity: "Product", entityId: id, action: "DELETE", beforeData: { code: product.code, name: product.name, variantCount: product.variants.length } } });
      await tx.outboxEvent.create({ data: { companyId: user.companyId, topic: `private-company-${user.companyId}`, eventName: "product.deleted.v1", aggregateId: id, payload: { productId: id, code: product.code } } });
      return { kind: "deleted" as const, productImages: product.images, inventoryImages: ownedItems.flatMap((variant) => variant.inventoryItem.images) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === "missing") return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    if (result.kind === "in-use") return apiError("PRODUCT_IN_USE", "El producto ya tiene historial. Inactívalo desde Editar para conservar su trazabilidad.", 409);
    await Promise.all([
      ...result.productImages.map((image) => destroyProductImage(image.publicId).catch(() => undefined)),
      ...result.inventoryImages.map((image) => destroyInventoryImage(image.publicId).catch(() => undefined)),
    ]);
    return apiSuccess({ id, outcome: "DELETED" as const });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return apiError("PRODUCT_IN_USE", "El producto ya tiene historial. Inactívalo desde Editar para conservar su trazabilidad.", 409);
    throw error;
  }
}
