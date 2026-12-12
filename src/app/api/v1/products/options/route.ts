import { colorOptions, createProductOption, plantTypeOptions, sizeOptions } from "@/app/api/v1/catalogs/product-options/handlers";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";

export async function GET() {
  try {
    const { companyId } = await requirePermission("products.read");
    const [sizes, colors, units, plantTypes] = await prisma.$transaction([
      sizeOptions(companyId),
      colorOptions(companyId),
      prisma.unitOfMeasure.findMany({ where: { companyId }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, symbol: true } }),
      plantTypeOptions(companyId),
    ]);
    return apiSuccess({ sizes, colors, units, plantTypes });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

export function POST(request: Request) {
  return createProductOption(request, "products.create");
}
