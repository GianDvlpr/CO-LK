import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { colorOptions, createProductOption, plantTypeOptions, sizeOptions } from "./handlers";

export async function GET() {
  try {
    const { companyId } = await requirePermission("catalogs.read");
    const [sizes, colors, plantTypes] = await prisma.$transaction([sizeOptions(companyId), colorOptions(companyId), plantTypeOptions(companyId)]);
    return apiSuccess({ sizes, colors, plantTypes });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

export function POST(request: Request) {
  return createProductOption(request, "catalogs.manage");
}
