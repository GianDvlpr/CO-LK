import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { productWriteError } from "@/modules/products/application/product-write-error";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("products.update");
    const { id } = await context.params;
    const where = { id, companyId: user.companyId, group: { not: "STANDARD" as const } };
    if (!z.uuid().safeParse(id).success) return apiError("SIZE_NOT_FOUND", "La talla no existe.", 404);
    const result = await prisma.$transaction(async (tx) => {
      const size = await tx.size.findFirst({ where, select: { code: true, group: true } });
      if (!size) return "missing";
      const deleted = await tx.size.deleteMany({ where: { ...where, variants: { none: {} } } });
      if (!deleted.count) return "in-use";
      await tx.auditLog.create({ data: {
        companyId: user.companyId, userId: user.id, module: "products", entity: "Size", entityId: id,
        action: "DELETE", beforeData: size,
      } });
      return "deleted";
    });
    if (result === "missing") return apiError("SIZE_NOT_FOUND", "La talla no existe.", 404);
    if (result === "in-use") return apiError("SIZE_IN_USE", "La talla ya se usa en una variante.", 409);
    return apiSuccess({ id });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return apiError("SIZE_IN_USE", "La talla ya se usa en una variante.", 409);
    }
    return productWriteError(error, "update");
  }
}
