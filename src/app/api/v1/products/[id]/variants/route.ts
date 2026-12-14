import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { createProductVariants, loadVariantCatalog } from "@/modules/products/application/product-variants";
import { productWriteError } from "@/modules/products/application/product-write-error";
import { addVariantsSchema } from "@/modules/products/application/variant-schema";
import { variantCombinationKey } from "@/modules/products/domain/variant-combinations";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    const parsed = addVariantsSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const duplicate = parsed.error.issues.find((issue) => issue.code === "custom");
      return duplicate ? apiError("PRODUCT_DUPLICATE_VARIANT", duplicate.message, 422)
        : apiError("VALIDATION_ERROR", "Las variantes contienen datos inválidos.", 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id}::uuid AND company_id = ${user.companyId}::uuid FOR UPDATE`;
      const product = await tx.product.findFirst({
        where: { id, companyId: user.companyId },
        include: { variants: { select: {
          sizeId: true, colorId: true, secondaryColorId: true, insertCode: true, heelPolished: true, presentationCode: true, inventoryItem: { select: { type: true } },
        } } },
      });
      if (!product) return { kind: "missing" } as const;
      if (product.variants.some(({ inventoryItem }) => inventoryItem.type !== "FINISHED_PRODUCT")) return { kind: "linked-inventory" } as const;

      const existing = new Set(product.variants.map(variantCombinationKey));
      const variants = parsed.data.variants.filter((variant) => !existing.has(variantCombinationKey(variant)));
      const skipped = parsed.data.variants.length - variants.length;
      if (!variants.length) return { kind: "saved", created: 0, skipped } as const;
      const catalog = await loadVariantCatalog(tx, user.companyId, parsed.data.unitId, variants);
      if (!catalog) return { kind: "invalid-reference" } as const;

      const skus = await createProductVariants(tx, product, catalog, { ...parsed.data, variants });
      await tx.product.update({ where: { id }, data: { updatedAt: new Date() } });
      await tx.auditLog.create({ data: {
        companyId: user.companyId, userId: user.id, module: "products", entity: "Product", entityId: id,
        action: "ADD_VARIANTS", afterData: { skus, unitId: parsed.data.unitId, minimumStock: parsed.data.minimumStock },
      } });
      await tx.outboxEvent.create({ data: {
        companyId: user.companyId, topic: `private-company-${user.companyId}`, eventName: "product.variants-added.v1",
        aggregateId: id, payload: { productId: id, count: skus.length },
      } });
      return { kind: "saved", created: skus.length, skipped } as const;
    });

    if (result.kind === "missing") return apiError("PRODUCT_NOT_FOUND", "El producto no existe.", 404);
    if (result.kind === "linked-inventory") return apiError("PRODUCT_LINKED_INVENTORY", "Este producto comercial está vinculado a un insumo de Almacén y tiene una sola variante.", 422);
    if (result.kind === "invalid-reference") return apiError("PRODUCT_INVALID_REFERENCE", "La unidad, talla o color no pertenece a la empresa o no está disponible.", 422);
    return apiSuccess({ created: result.created, skipped: result.skipped }, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return apiError("PRODUCT_DUPLICATE", "Uno de los SKU generados ya está en uso.", 409);
      if (error.code === "P2003" || error.code === "P2034") return apiError("PRODUCT_VARIANT_CONFLICT", "El producto o su catálogo cambió. Actualiza la lista y vuelve a intentarlo.", 409);
    }
    return productWriteError(error, "update");
  }
}
