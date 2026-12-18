import { apiError, apiSuccess } from "@/lib/http/api-response";
import { prisma } from "@/lib/database/prisma";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { knownQuotationError } from "@/modules/quotations/application/quotation-http";
import { convertQuotationToOrder, transitionQuotation } from "@/modules/quotations/application/quotation-service";
import { z } from "zod";

const permissions = {
  send: "quotations.send",
  approve: "quotations.approve",
  reject: "quotations.reject",
  convert: "quotations.convert",
} as const;
const revisionSchema = z.strictObject({ expectedUpdatedAt: z.iso.datetime().optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string; action: string }> }) {
  try { requireSameOrigin(request); } catch (error) { const response = knownQuotationError(error); if (response) return response; throw error; }
  const { id, action } = await context.params;
  if (!Object.hasOwn(permissions, action)) return apiError("QUOTATION_ACTION_NOT_FOUND", "La acción solicitada no existe.", 404);
  const typedAction = action as keyof typeof permissions;
  try {
    const user = await requirePermission(permissions[typedAction]);
    if (!z.uuid().safeParse(id).success) return apiError("VALIDATION_ERROR", "El identificador de la cotización es inválido.", 400);
    const parsed = revisionSchema.safeParse(request.body ? await request.json().catch(() => null) : {});
    if (!parsed.success) return apiError("VALIDATION_ERROR", "La vista previa de la cotización es inválida.", 400);
    const expectedUpdatedAt = parsed.data.expectedUpdatedAt ? new Date(parsed.data.expectedUpdatedAt) : undefined;
    const command = { companyId: user.companyId, userId: user.id, quotationId: id, expectedUpdatedAt };
    if (typedAction === "convert") return apiSuccess(await convertQuotationToOrder(prisma, command));
    return apiSuccess(await transitionQuotation(prisma, { ...command, transition: typedAction }));
  } catch (error) {
    const response = knownQuotationError(error);
    if (response) return response;
    throw error;
  }
}
