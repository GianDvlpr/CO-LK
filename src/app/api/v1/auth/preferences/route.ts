import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requireUser } from "@/modules/auth/application/session-service";
import { THEME_MODES, THEME_PALETTES } from "@/modules/users/domain/user-theme";

const schema = z.object({
  themeMode: z.enum(THEME_MODES),
  themePalette: z.enum(THEME_PALETTES),
});

export async function PATCH(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await requireUser();
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "El tema seleccionado no es válido.", 400);

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: parsed.data,
        select: { themeMode: true, themePalette: true },
      });
      await tx.auditLog.create({
        data: {
          companyId: user.companyId,
          userId: user.id,
          module: "users",
          entity: "User",
          entityId: user.id,
          action: "UPDATE_THEME",
          afterData: saved,
        },
      });
      return saved;
    });

    return apiSuccess(updated);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}
