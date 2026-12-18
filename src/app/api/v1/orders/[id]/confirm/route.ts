import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { confirmSalesOrder, OrderError } from "@/modules/orders/application/order-service";

const previewSchema = z.strictObject({ expectedUpdatedAt: z.iso.datetime().optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("orders.confirm");
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) return apiError("VALIDATION_ERROR", "El identificador del pedido es inválido.", 400);
    let expectedUpdatedAt: Date | undefined;
    if (request.body) {
      const parsed = previewSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return apiError("VALIDATION_ERROR", "La vista previa del pedido es inválida.", 400);
      if (parsed.data.expectedUpdatedAt) expectedUpdatedAt = new Date(parsed.data.expectedUpdatedAt);
    }
    return apiSuccess(await confirmSalesOrder(prisma, {
      companyId: user.companyId, userId: user.id, orderId: id, expectedUpdatedAt,
    }));
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof OrderError) {
      const status = error.code === "ORDER_NOT_FOUND" ? 404 : error.code === "ORDER_CHANGED" ? 409 : 422;
      return apiError(error.code, error.message, status);
    }
    throw error;
  }
}
