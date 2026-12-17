import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { prepareAndIssueInvoice } from "@/modules/ai-chat/application/invoice-draft";
import { knownSaleError } from "@/modules/sales/application/sale-http";

const schema = z.object({ series: z.string().trim().min(1).max(20) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try { requireSameOrigin(request); } catch (error) { const response = knownSaleError(error); if (response) return response; throw error; }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_ERROR", "La serie de factura no es válida.", 400);
  try {
    const user = await requirePermission("sales.issue");
    const { id } = await context.params;
    return apiSuccess(await prepareAndIssueInvoice(prisma, {
      companyId: user.companyId,
      userId: user.id,
      saleId: id,
      series: parsed.data.series,
    }));
  } catch (error) {
    const response = knownSaleError(error);
    if (response) return response;
    throw error;
  }
}
