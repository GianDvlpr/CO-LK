import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { promptTemplateSchema, systemPromptTemplates } from "@/modules/ai-chat/application/prompt-templates";

function known(error: unknown) {
  if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("AI_TEMPLATE_DUPLICATE", "Ya tienes una plantilla con ese nombre.", 409);
  return null;
}

export async function GET() {
  try {
    const user = await requirePermission("sales.read");
    const personal = await prisma.aiPromptTemplate.findMany({
      where: { companyId: user.companyId, userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, content: true, updatedAt: true },
    });
    return apiSuccess({
      items: [
        ...systemPromptTemplates,
        ...personal.map((item) => ({ ...item, system: false, updatedAt: item.updatedAt.toISOString() })),
      ],
    });
  } catch (error) {
    const response = known(error);
    if (response) return response;
    throw error;
  }
}

export async function POST(request: Request) {
  try { requireSameOrigin(request); } catch (error) { const response = known(error); if (response) return response; throw error; }
  const parsed = promptTemplateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_ERROR", "Indica un nombre y contenido válidos para la plantilla.", 400);
  try {
    const user = await requirePermission("sales.read");
    const saved = await prisma.$transaction(async (tx) => {
      const item = await tx.aiPromptTemplate.create({ data: { companyId: user.companyId, userId: user.id, ...parsed.data } });
      await tx.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "ai-assistant", entity: "AiPromptTemplate", entityId: item.id, action: "CREATE", afterData: { name: item.name } } });
      return item;
    });
    return apiSuccess({ ...saved, system: false }, 201);
  } catch (error) {
    const response = known(error);
    if (response) return response;
    throw error;
  }
}
