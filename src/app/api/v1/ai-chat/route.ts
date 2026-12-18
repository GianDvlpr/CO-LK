import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AiChatError } from "@/modules/ai-chat/application/errors";
import { aiChatRequestSchema } from "@/modules/ai-chat/application/schemas";
import { answerAiChat } from "@/modules/ai-chat/application/chat-service";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { getRequestIp, getRequestUserAgent } from "@/modules/auth/application/request-metadata";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const parsed = aiChatRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "La conversación enviada no es válida.", 400);
    const user = await requirePermission("sales.read");
    const result = await answerAiChat(prisma, {
      companyId: user.companyId,
      userId: user.id,
      permissions: user.permissions,
      isSuperadmin: user.roles.includes("SUPERADMIN"),
      canCreateQuotation: user.permissions.includes("quotations.create"),
      canCreateOrder: user.permissions.includes("orders.create"),
      canCreateProduction: user.permissions.includes("production.create"),
      canCreateSale: user.permissions.includes("sales.create"),
      canIssueSale: user.permissions.includes("sales.issue"),
      canIssueGuide: user.permissions.includes("sales.issue"),
      canAskOpenQuestions: user.roles.includes("SUPERADMIN") || user.roles.includes("ADMIN"),
    }, parsed.data);

    await prisma.auditLog.create({ data: {
      companyId: user.companyId,
      userId: user.id,
      module: "ai-assistant",
      entity: "AiChat",
      entityId: crypto.randomUUID(),
      action: "QUERY",
      ipAddress: getRequestIp(request),
      userAgent: getRequestUserAgent(request),
      requestPath: new URL(request.url).pathname,
      afterData: {
        provider: parsed.data.provider,
        model: parsed.data.model,
        messageCount: parsed.data.messages.length,
        toolsUsed: result.toolsUsed,
      },
    } });

    return apiSuccess(result);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof AiChatError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}
