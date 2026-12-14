import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { isCloudinaryConfigured } from "@/lib/cloudinary/server";
import { getOrderImageProviderOptions } from "@/modules/orders/application/order-image-import";

export async function GET() {
  try {
    const user = await requirePermission("orders.read");
    const [customers, variants, currencies, componentItems] = await prisma.$transaction([
      prisma.customer.findMany({ where: { companyId: user.companyId, active: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, priceTier: true, taxId: true, brands: { where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, active: true } } } }),
      prisma.productVariant.findMany({ where: { active: true, product: { companyId: user.companyId, active: true } }, orderBy: { sku: "asc" }, include: { product: { select: { id: true, wholesalePrice: true, semiWholesalePrice: true, retailPrice: true, code: true, matrixCode: true, name: true, sizeGroup: true } }, size: { select: { code: true, name: true, group: true, numericValue: true } }, color: { select: { code: true, name: true } }, secondaryColor: { select: { code: true, name: true } }, inventoryItem: { select: { unit: { select: { symbol: true } } } } } }),
      prisma.currency.findMany({ where: { companyId: user.companyId }, orderBy: [{ isBase: "desc" }, { code: "asc" }], select: { id: true, code: true, name: true, symbol: true, isBase: true, exchangeRates: { orderBy: { rateDate: "desc" }, take: 1, select: { rate: true, rateDate: true } } } }),
      prisma.inventoryItem.findMany({ where: { companyId: user.companyId, active: true, type: "COMPONENT" }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, type: true, componentMaterial: true, active: true, unit: { select: { symbol: true } } } }),
    ]);
    return apiSuccess({ customers, variants, currencies, componentItems, imageImport: { cloudinaryConfigured: isCloudinaryConfigured(), providers: getOrderImageProviderOptions() } });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}
