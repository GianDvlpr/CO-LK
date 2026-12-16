import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { promptTemplateSchema } from "@/modules/ai-chat/application/prompt-templates";

function known(error: unknown) {
  if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("AI_TEMPLATE_DUPLICATE", "Ya tienes una plantilla con ese nombre.", 409);
  return null;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try { requireSameOrigin(request); } catch (error) { const response = known(error); if (response) return response; throw error; }
  const parsed = promptTemplateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_ERROR", "Indica un nombre y contenido válidos para la plantilla.", 400);
  try {
    const user = await requirePermission("sales.read");
    const { id } = await context.params;
    const current = await prisma.aiPromptTemplate.findFirst({ where: { id, companyId: user.companyId, userId: user.id } });
    if (!current) return apiError("AI_TEMPLATE_NOT_FOUND", "La plantilla personal no existe.", 404);
    const saved = await prisma.$transaction(async (tx) => {
      const item = await tx.aiPromptTemplate.update({ where: { id: current.id }, data: parsed.data });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "ai-assistant", entity: "AiPromptTemplate", entityId: item.id, action: "UPDATE", beforeData: { name: current.name }, afterData: { name: item.name } } });
      return item;
    });
    return apiSuccess({ ...saved, system: false });
  } catch (error) {
    const response = known(error);
    if (response) return response;
    throw error;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { requireSameOrigin(request); } catch (error) { const response = known(error); if (response) return response; throw error; }
  try {
    const user = await requirePermission("sales.read");
    const { id } = await context.params;
    const current = await prisma.aiPromptTemplate.findFirst({ where: { id, companyId: user.companyId, userId: user.id } });
    if (!current) return apiError("AI_TEMPLATE_NOT_FOUND", "La plantilla personal no existe.", 404);
    await prisma.$transaction(async (tx) => {
      await tx.aiPromptTemplate.delete({ where: { id: current.id } });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "ai-assistant", entity: "AiPromptTemplate", entityId: current.id, action: "DELETE", beforeData: { name: current.name } } });
    });
    return apiSuccess({ id: current.id });
  } catch (error) {
    const response = known(error);
    if (response) return response;
    throw error;
  }
}
