import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { getAiModelAdministrationItems, getManagedAiModelOptions } from "@/modules/ai-chat/infrastructure/config";

const schema = z.object({
  provider: z.enum(["openai", "anthropic", "deepseek", "nvidia"]),
  model: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(150),
  active: z.boolean().default(true),
});

async function superadmin() {
  const user = await requirePermission("sales.read");
  return user.roles.includes("SUPERADMIN") ? user : null;
}

export async function GET() {
  try {
    const user = await superadmin();
    if (!user) return apiError("FORBIDDEN", "Solo un superadministrador puede administrar los modelos de IA.", 403);
    return apiSuccess({
      items: await getAiModelAdministrationItems(prisma, user.companyId),
      options: await getManagedAiModelOptions(prisma, user.companyId, true),
    });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

export async function POST(request: Request) {
  try { requireSameOrigin(request); } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_ERROR", "Indica proveedor, modelo y nombre visible válidos.", 400);
  try {
    const user = await superadmin();
    if (!user) return apiError("FORBIDDEN", "Solo un superadministrador puede administrar los modelos de IA.", 403);
    const item = await prisma.$transaction(async (tx) => {
      const saved = await tx.aiModelConfiguration.upsert({
        where: { companyId_provider_model: { companyId: user.companyId, provider: parsed.data.provider, model: parsed.data.model } },
        create: { companyId: user.companyId, ...parsed.data },
        update: { label: parsed.data.label, active: parsed.data.active },
      });
      await tx.auditLog.create({ data: {
        companyId: user.companyId,
        userId: user.id,
        module: "ai-assistant",
        entity: "AiModelConfiguration",
        entityId: saved.id,
        action: "UPSERT",
        afterData: { provider: saved.provider, model: saved.model, label: saved.label, active: saved.active },
      } });
      return saved;
    });
    return apiSuccess(item, 201);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("AI_MODEL_DUPLICATE", "Ese modelo ya está registrado para el proveedor.", 409);
    throw error;
  }
}
