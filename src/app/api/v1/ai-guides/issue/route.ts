import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { knownElectronicBillingError } from "@/modules/electronic-billing/application/electronic-billing-http";
import { createStandaloneElectronicDocument } from "@/modules/electronic-billing/application/electronic-document-service";
import { createElectronicDocumentSchema } from "@/modules/electronic-billing/application/schemas";

const requestSchema = z.object({
  saleId: z.string().uuid(),
  kind: z.enum(["SENDER_GUIDE", "CARRIER_GUIDE"]),
  operationKey: z.string().trim().min(8).max(120).regex(/^[A-Za-z0-9:_-]+$/),
  payload: z.record(z.string(), z.unknown()),
});

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const envelope = requestSchema.safeParse(await request.json().catch(() => null));
    if (!envelope.success) return apiError("VALIDATION_ERROR", "La guía preparada no es válida.", 400);
    const document = createElectronicDocumentSchema.safeParse({
      kind: envelope.data.kind,
      operationKey: envelope.data.operationKey,
      payload: envelope.data.payload,
    });
    if (!document.success) {
      const fields = Object.fromEntries(document.error.issues.map((issue) => [issue.path.join("."), issue.message]));
      return apiError("VALIDATION_ERROR", "La guía contiene datos inválidos.", 400, fields);
    }
    if (document.data.kind !== "SENDER_GUIDE" && document.data.kind !== "CARRIER_GUIDE") {
      return apiError("VALIDATION_ERROR", "El documento no es una guía permitida.", 400);
    }
    const user = await requirePermission("sales.issue");
    return apiSuccess(await createStandaloneElectronicDocument(prisma, {
      companyId: user.companyId,
      userId: user.id,
      sourceSaleId: envelope.data.saleId,
      input: document.data,
    }), 201);
  } catch (error) {
    const response = knownElectronicBillingError(error);
    if (response) return response;
    throw error;
  }
}
