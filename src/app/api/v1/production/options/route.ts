import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";

export async function GET() {
  try {
    const user = await requirePermission("production.read");
    const [warehouses, variants, recipes, intermediateRecipes, machines, materials, salesOrders, customerBrands, operators] = await prisma.$transaction([
      prisma.warehouse.findMany({ where: { companyId: user.companyId, active: true }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
      prisma.productVariant.findMany({ where: { active: true, product: { companyId: user.companyId, active: true } }, include: { product: { select: { id: true, code: true, matrixCode: true, name: true } }, size: { select: { id: true, code: true, name: true, sortOrder: true } }, color: { select: { id: true, code: true, name: true } }, secondaryColor: { select: { id: true, code: true, name: true } } }, orderBy: { sku: "asc" } }),
      prisma.recipe.findMany({ where: { companyId: user.companyId, status: "ACTIVE", productId: { not: null } }, include: { product: { select: { id: true, code: true, name: true } }, versions: { where: { isActive: true }, select: { id: true, version: true, yieldQuantity: true, ingredients: { select: { quantity: true, item: { select: { id: true, code: true, name: true, unit: { select: { symbol: true } } } } } } }, take: 1 } }, orderBy: { name: "asc" } }),
      prisma.recipe.findMany({ where: { companyId: user.companyId, status: "ACTIVE", outputItemId: { not: null } }, include: { outputItem: { select: { id: true, code: true, name: true, lotTrackingMode: true, unit: { select: { symbol: true } } } }, versions: { where: { isActive: true }, select: { id: true, version: true, yieldQuantity: true, costStructure: { select: { laborTariff: true, energyTariff: true, waterTariff: true, machineryCost: true } }, ingredients: { select: { quantity: true, item: { select: { id: true, code: true, name: true, unit: { select: { symbol: true } } } } } } }, take: 1 } }, orderBy: { name: "asc" } }),
      prisma.machine.findMany({ where: { companyId: user.companyId, status: { not: "OUT_OF_SERVICE" } }, select: { id: true, code: true, name: true, type: true, status: true }, orderBy: { code: "asc" } }),
      prisma.inventoryItem.findMany({ where: { companyId: user.companyId, active: true, type: { not: "FINISHED_PRODUCT" } }, select: { id: true, code: true, name: true, type: true, unit: { select: { symbol: true } } }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
      prisma.salesOrder.findMany({ where: { companyId: user.companyId, status: { in: ["CONFIRMED", "IN_PRODUCTION"] } }, select: { id: true, number: true, fulfillment: true, customerBrandId: true, customer: { select: { id: true, name: true } }, promisedAt: true, lines: { where: { productionOrderId: null }, select: { id: true, productVariantId: true, fenceItemId: true, toeInsertItemId: true, heelInsertItemId: true, quantity: true } } }, orderBy: { requestedAt: "desc" } }),
      prisma.customerBrand.findMany({ where: { active: true, customer: { companyId: user.companyId, active: true } }, select: { id: true, customerId: true, name: true }, orderBy: { name: "asc" } }),
      prisma.productionOperator.findMany({ where: { companyId: user.companyId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    return apiSuccess({ warehouses, variants, recipes, intermediateRecipes, machines, materials, salesOrders, customerBrands, operators });
  } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
}
