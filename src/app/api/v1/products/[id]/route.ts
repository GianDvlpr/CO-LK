import { Prisma } from "@prisma/client";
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

export const runtime = "nodejs";

const schema = z.object({
  matrixCode: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).optional(),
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
        include: { variants: { include: { size: true, color: true, secondaryColor: true, inventoryItem: true } } },
      });
      if (!product) return null;
      const activeChanged = product.active !== parsed.data.active;
      const value = await tx.product.update({ where: { id }, data: { ...parsed.data, matrixCode, description: parsed.data.description || null } });
      for (const variant of product.variants) {
        const sku = buildProductSku({ matrixCode, primaryColorCode: variant.color.code, secondaryColorCode: variant.secondaryColor?.code, sizeCode: variant.size.code });
        const colorLabel = productVariantColorLabel(variant.color.name, variant.secondaryColor?.name);
        if (variant.inventoryItem.type === "FINISHED_PRODUCT") {
          await tx.inventoryItem.update({ where: { id: variant.inventoryItemId }, data: { code: sku, name: `${parsed.data.name} · ${variant.size.name} · ${colorLabel}`, ...(activeChanged ? { active: parsed.data.active } : {}) } });
        }
        await tx.productVariant.update({ where: { id: variant.id }, data: { sku, ...(activeChanged ? { active: parsed.data.active } : {}) } });
      }
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, entity: "Product", entityId: id, action: "UPDATE", beforeData: { name: product.name, matrixCode: product.matrixCode, description: product.description, active: product.active }, afterData: { ...parsed.data, matrixCode } } });
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!updated) return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    return apiSuccess(updated);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("PRODUCT_DUPLICATE", "El código de matriz o uno de los SKU generados ya existe.", 409);
    throw error;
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
