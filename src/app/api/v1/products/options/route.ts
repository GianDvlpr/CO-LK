import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { buildGroupedSizeCode, footwearSizeGroups, groupedSizeSortOrder } from "@/modules/products/domain/size-groups";

const schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SIZE"), group: z.enum(footwearSizeGroups), numericValue: z.number().int() }),
  z.object({ type: z.literal("COLOR"), code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(80), hex: z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional()) }),
]);

export async function GET() {
  try {
    const user = await requirePermission("products.read");
    const [sizes, colors, units] = await prisma.$transaction([
      prisma.size.findMany({ where: { companyId: user.companyId }, orderBy: [{ group: "asc" }, { numericValue: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
      prisma.color.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } }),
      prisma.unitOfMeasure.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, symbol: true } }),
    ]);
    return apiSuccess({ sizes, colors, units });
  } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
}

export async function POST(request: Request) {
  try { requireSameOrigin(request); } catch (error) { if (error instanceof AuthError) return apiError(error.code, error.message, error.status); throw error; }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_ERROR", "La talla o color contiene datos inválidos.", 400);
  try {
    const user = await requirePermission("products.create");
    const result = parsed.data.type === "SIZE"
      ? await prisma.size.create({ data: {
        companyId: user.companyId,
        code: buildGroupedSizeCode(parsed.data.group, parsed.data.numericValue),
        name: String(parsed.data.numericValue),
        group: parsed.data.group,
        numericValue: parsed.data.numericValue,
        sortOrder: groupedSizeSortOrder(parsed.data.group, parsed.data.numericValue),
      } })
      : await prisma.color.create({ data: { companyId: user.companyId, code: parsed.data.code.toUpperCase(), name: parsed.data.name, hex: parsed.data.hex } });
    return apiSuccess(result, 201);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Error && error.message === "SIZE_OUT_OF_GROUP_RANGE") return apiError("SIZE_OUT_OF_GROUP_RANGE", "La talla no pertenece al rango configurado para ese grupo.", 422);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return apiError("PRODUCT_OPTION_DUPLICATE", "Ya existe esa talla dentro del grupo o un color con ese código.", 409);
    throw error;
  }
}
