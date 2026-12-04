import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { buildGroupedSizeCode, footwearSizeGroups, groupedSizeSortOrder, maximumSizeNumber, minimumSizeNumber } from "@/modules/products/domain/size-groups";

const schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SIZE"), group: z.enum(footwearSizeGroups), numericValue: z.number().int().min(minimumSizeNumber).max(maximumSizeNumber) }),
  z.object({ type: z.literal("COLOR"), code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(80), hex: z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional()) }),
]);

export async function GET() {
  try {
    const user = await requirePermission("products.read");
    const [sizes, colors, units] = await prisma.$transaction([
      prisma.size.findMany({ where: { companyId: user.companyId }, orderBy: [{ group: "asc" }, { numericValue: "asc" }, { sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { variants: true } } } }),
      prisma.color.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } }),
      prisma.unitOfMeasure.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, symbol: true } }),
    ]);
    return apiSuccess({ sizes, colors, units });
  } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
}

export async function POST(request: Request) {
  try { requireSameOrigin(request); } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
  try {
    const user = await requirePermission("products.create");
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "La talla o color contiene datos inválidos.", 400);
    const data = parsed.data;
    const result = data.type === "SIZE"
      ? await prisma.$transaction(async (tx) => {
        const size = await tx.size.create({ data: {
          companyId: user.companyId,
          code: buildGroupedSizeCode(data.group, data.numericValue),
          name: String(data.numericValue),
          group: data.group,
          numericValue: data.numericValue,
          sortOrder: groupedSizeSortOrder(data.group, data.numericValue),
        } });
        await tx.auditLog.create({ data: {
          companyId: user.companyId, userId: user.id, module: "products", entity: "Size", entityId: size.id,
          action: "CREATE", afterData: { code: size.code, group: size.group },
        } });
        return size;
      })
      : await prisma.color.create({ data: { companyId: user.companyId, code: data.code.toUpperCase(), name: data.name, hex: data.hex } });
    return apiSuccess(result, 201);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("PRODUCT_OPTION_DUPLICATE", "Ya existe esa talla dentro del grupo o un color con ese código.", 409);
    throw error;
  }
}
