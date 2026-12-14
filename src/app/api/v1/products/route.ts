import { Prisma } from "@prisma/client";
import { productPriceFields } from "@/modules/products/application/price-schema";
import { productWriteError } from "@/modules/products/application/product-write-error";
import { productMaterialSchema } from "@/modules/products/application/material-schema";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { nextBusinessCode } from "@/lib/database/business-code";
import { normalizeMatrixCode } from "@/modules/products/domain/product-sku";
import { footwearSizeGroups } from "@/modules/products/domain/size-groups";
import { createProductVariants, loadVariantCatalog } from "@/modules/products/application/product-variants";
import { variantStockFields, variantsSchema } from "@/modules/products/application/variant-schema";
import { productSizeGroups } from "@/modules/products/domain/variant-combinations";
import { plantTypeIdsSchema, plantTypeReferences, plantTypeSelect } from "@/modules/products/application/plant-types";

const createSchema = z.object({
  ...productPriceFields,
  matrixCode: z.string().trim().min(1).max(50), name: z.string().trim().min(1).max(150), description: z.string().trim().max(500).optional(),
  material: productMaterialSchema.nullable().optional(),
  plantTypeIds: plantTypeIdsSchema,
  sizeGroup: z.enum(footwearSizeGroups).optional(),
  ...variantStockFields,
  variants: variantsSchema,
});

function knownError(error: unknown) {
  if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
  if (error instanceof Error && error.message === "PRODUCT_INVALID_PLANT_TYPE") return apiError(error.message, "Algún tipo de planta no pertenece al catálogo de la empresa.", 422);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("PRODUCT_DUPLICATE", "El código, SKU o combinación talla/color ya existe.", 409);
  return null;
}

export async function GET() {
  try {
    const user = await requirePermission("products.read");
    const items = await prisma.product.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" }, include: { plantTypes: { where: { companyId: user.companyId }, orderBy: { name: "asc" }, select: plantTypeSelect }, images: { orderBy: { sortOrder: "asc" } }, variants: { orderBy: { sku: "asc" }, include: { size: true, color: true, secondaryColor: true, inventoryItem: { include: { unit: { select: { symbol: true } }, balances: { where: { lotId: null }, select: { onHandQuantity: true } } } } } }, _count: { select: { recipes: true } } } });
    return apiSuccess({ items });
  } catch (error) { const response = knownError(error); if (response) return response; throw error; }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.create");
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const duplicate = parsed.error.issues.find((issue) => issue.code === "custom" && issue.path[0] === "variants");
      return duplicate ? apiError("PRODUCT_DUPLICATE_VARIANT", duplicate.message, 422)
        : apiError("VALIDATION_ERROR", "El producto contiene datos inválidos.", 400);
    }
    const matrixCode = normalizeMatrixCode(parsed.data.matrixCode);
    if (!matrixCode) return apiError("PRODUCT_INVALID_MATRIX", "El código de matriz no es válido.", 422);
    const { sizeGroup, unitId, minimumStock, variants, plantTypeIds = [], ...details } = parsed.data;
    const created = await prisma.$transaction(async (tx) => {
      const catalog = await loadVariantCatalog(tx, user.companyId, unitId, variants);
      if (!catalog || (sizeGroup && catalog.sizes.some((size) => size.group !== sizeGroup))) return null;
      const types = await plantTypeReferences(tx, user.companyId, plantTypeIds);
      const code = await nextBusinessCode(tx, user.companyId, "PRODUCT");
      const product = await tx.product.create({ data: {
        ...details, companyId: user.companyId, code, matrixCode, sizeGroup: productSizeGroups(catalog.sizes, "STANDARD")[0],
        ...(types.length ? { plantTypes: { connect: types } } : {}),
      } });
      await createProductVariants(tx, product, catalog, { unitId, minimumStock, variants });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, entity: "Product", entityId: product.id, action: "CREATE", afterData: { code: product.code, material: product.material, plantTypeIds, wholesalePrice: details.wholesalePrice, semiWholesalePrice: details.semiWholesalePrice, retailPrice: details.retailPrice, variantCount: variants.length } } });
      await tx.outboxEvent.create({ data: { companyId: user.companyId, topic: `private-company-${user.companyId}`, eventName: "product.created.v1", aggregateId: product.id, payload: { productId: product.id, code: product.code } } });
      return product;
    });
    return created ? apiSuccess(created, 201)
      : apiError("PRODUCT_INVALID_REFERENCE", "La unidad, talla o color no pertenece a la empresa o no está disponible.", 422);
  } catch (error) {
    return knownError(error) ?? productWriteError(error, "create");
  }
}
