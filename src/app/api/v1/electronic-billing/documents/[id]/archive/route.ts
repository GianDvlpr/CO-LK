import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { archiveElectronicArtifact } from "@/modules/electronic-billing/application/electronic-document-service";
import { knownElectronicBillingError } from "@/modules/electronic-billing/application/electronic-billing-http";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";

const schema = z.object({ artifact: z.enum(["pdf", "xml", "cdr"]) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "Selecciona PDF, XML o CDR.", 400);
    const user = await requirePermission("sales.print");
    const { id } = await context.params;
    return apiSuccess(await archiveElectronicArtifact(prisma, { companyId: user.companyId, userId: user.id, documentId: id, artifact: parsed.data.artifact }), 201);
  } catch (error) {
    const response = knownElectronicBillingError(error);
    if (response) return response;
    throw error;
  }
}
