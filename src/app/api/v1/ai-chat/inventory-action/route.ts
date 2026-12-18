import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { inventoryActionPermissions, inventoryConfirmationSchema, isInventoryPreview, prepareInventoryOperation } from "@/modules/ai-chat/application/inventory-actions";
import { dispatchSalesOrder, OrderError } from "@/modules/orders/application/order-service";
import { completeProductionOrder, ProductionError, releaseProductionOrder, startProductionOrder } from "@/modules/production/application/production-service";

const toolByAction = {
  release: "prepare_production_release", start: "prepare_production_start",
  complete: "prepare_production_completion", dispatch: "prepare_order_dispatch",
} as const;

class PreviewChanged extends Error {}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const parsed = inventoryConfirmationSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "La vista previa no es válida.", 400);
    const input = parsed.data;
    const user = await requirePermission(inventoryActionPermissions[input.action]);
    const verify = async (database: Prisma.TransactionClient) => {
      const preparation = await prepareInventoryOperation(database, user.companyId, toolByAction[input.action], input.completion ?? { reference: input.reference }, input.id);
      if (!isInventoryPreview(preparation) || preparation.draft.revision !== input.revision) throw new PreviewChanged();
      return preparation;
    };
    const command = { companyId: user.companyId, userId: user.id, orderId: input.id,
      beforeTransition: async (tx: Prisma.TransactionClient) => { await verify(tx); } };
    if (input.action === "release") await releaseProductionOrder(prisma, command);
    if (input.action === "start") await startProductionOrder(prisma, command);
    if (input.action === "dispatch") await dispatchSalesOrder(prisma, command);
    if (input.action === "complete") {
      const preview = await verify(prisma);
      if (!preview.write) throw new PreviewChanged();
      await completeProductionOrder(prisma, { ...command, ...preview.write });
    }
    return apiSuccess({ action: input.action });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof PreviewChanged || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) {
      return apiError("PREVIEW_CHANGED", "El estado, las cantidades o las existencias cambiaron. Solicita una nueva vista previa.", 409);
    }
    if (error instanceof ProductionError || error instanceof OrderError) return apiError(error.code, error.message, 422);
    throw error;
  }
}
