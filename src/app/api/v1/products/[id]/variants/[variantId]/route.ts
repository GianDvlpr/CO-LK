import { Prisma } from "@prisma/client";
import { z } from "zod";
import { destroyInventoryImage } from "@/lib/cloudinary/server";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import {
  countInventoryItemReferences,
  countVariantReferences,
  hasBlockingReferences,
} from "@/modules/products/application/product-removal";

export const runtime = "nodejs";

const statusSchema = z.object({ active: z.boolean() });
type Context = { params: Promise<{ id: string; variantId: string }> };

function validIds(id: string, variantId: string) {
  return z.uuid().safeParse(id).success && z.uuid().safeParse(variantId).success;
}

export async function PATCH(request: Request, context: Context) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const { id, variantId } = await context.params;
    const parsed = statusSchema.safeParse(await request.json().catch(() => null));
    if (!validIds(id, variantId)) return apiError("PRODUCT_VARIANT_NOT_FOUND", "La variante no existe.", 404);
    if (!parsed.success) return apiError("VALIDATION_ERROR", "El estado de la variante no es válido.", 400);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id}::uuid AND company_id = ${user.companyId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM product_variants WHERE id = ${variantId}::uuid AND product_id = ${id}::uuid FOR UPDATE`;
      const variant = await tx.productVariant.findFirst({
        where: { id: variantId, productId: id, product: { companyId: user.companyId } },
        select: { id: true, sku: true, active: true, inventoryItemId: true, inventoryItem: { select: { type: true } } },
      });
      if (!variant) return null;
      const updated = await tx.productVariant.update({ where: { id: variantId }, data: { active: parsed.data.active } });
      if (variant.inventoryItem.type === "FINISHED_PRODUCT") await tx.inventoryItem.update({ where: { id: variant.inventoryItemId }, data: { active: parsed.data.active } });
      const activeVariants = await tx.productVariant.count({ where: { productId: id, active: true } });
      const productActive = parsed.data.active || activeVariants > 0;
      await tx.product.update({ where: { id }, data: { active: productActive } });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "products", entity: "ProductVariant", entityId: variantId, action: parsed.data.active ? "ACTIVATE" : "DEACTIVATE", beforeData: { sku: variant.sku, active: variant.active }, afterData: { sku: variant.sku, active: parsed.data.active } } });
      await tx.outboxEvent.create({ data: { companyId: user.companyId, topic: `private-company-${user.companyId}`, eventName: "product.variant-status-changed.v1", aggregateId: variantId, payload: { productId: id, variantId, active: parsed.data.active } } });
      return { ...updated, productActive };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result) return apiError("PRODUCT_VARIANT_NOT_FOUND", "La variante no existe.", 404);
    return apiSuccess(result);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const { id, variantId } = await context.params;
    if (!validIds(id, variantId)) return apiError("PRODUCT_VARIANT_NOT_FOUND", "La variante no existe.", 404);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id}::uuid AND company_id = ${user.companyId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM product_variants WHERE id = ${variantId}::uuid AND product_id = ${id}::uuid FOR UPDATE`;
      const variant = await tx.productVariant.findFirst({
        where: { id: variantId, productId: id, product: { companyId: user.companyId } },
        select: { id: true, sku: true, inventoryItemId: true, inventoryItem: { select: { type: true, images: { select: { publicId: true } } } } },
      });
      if (!variant) return { kind: "missing" as const };
      if (await tx.productVariant.count({ where: { productId: id } }) <= 1) return { kind: "last" as const };

      const [variantReferences, itemReferences] = await Promise.all([
        countVariantReferences(tx, [variantId]),
        countInventoryItemReferences(tx, [variant.inventoryItemId]),
      ]);
      if (hasBlockingReferences([...variantReferences, ...itemReferences])) return { kind: "in-use" as const };

      await tx.productVariant.delete({ where: { id: variantId } });
      const ownedItem = variant.inventoryItem.type === "FINISHED_PRODUCT";
      if (ownedItem) await tx.inventoryItem.delete({ where: { id: variant.inventoryItemId } });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "products", entity: "ProductVariant", entityId: variantId, action: "DELETE", beforeData: { productId: id, sku: variant.sku } } });
      await tx.outboxEvent.create({ data: { companyId: user.companyId, topic: `private-company-${user.companyId}`, eventName: "product.variant-deleted.v1", aggregateId: variantId, payload: { productId: id, variantId, sku: variant.sku } } });
      return { kind: "deleted" as const, images: ownedItem ? variant.inventoryItem.images : [] };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === "missing") return apiError("PRODUCT_VARIANT_NOT_FOUND", "La variante no existe.", 404);
    if (result.kind === "last") return apiError("PRODUCT_LAST_VARIANT", "Es la única variante. Elimina el producto completo desde su fila principal.", 409);
    if (result.kind === "in-use") return apiError("PRODUCT_VARIANT_IN_USE", "La variante ya tiene historial. Inactívala para conservar su trazabilidad.", 409);
    await Promise.all(result.images.map((image) => destroyInventoryImage(image.publicId).catch(() => undefined)));
    return apiSuccess({ id: variantId, outcome: "DELETED" as const });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return apiError("PRODUCT_VARIANT_IN_USE", "La variante ya tiene historial. Inactívala para conservar su trazabilidad.", 409);
    throw error;
  }
}
