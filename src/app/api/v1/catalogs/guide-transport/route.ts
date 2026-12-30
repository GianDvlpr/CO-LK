import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { guideTransportSchema } from "@/modules/catalogs/domain/guide-transport";

export async function GET(request: Request) {
  try {
    const optionsOnly = new URL(request.url).searchParams.get("options") === "1";
    const { companyId } = await requirePermission(optionsOnly ? "sales.issue" : "catalogs.read");
    const where = { companyId, active: optionsOnly ? true : undefined };
    const [vehicles, drivers] = await prisma.$transaction([
      prisma.guideVehicle.findMany({ where, orderBy: { plate: "asc" }, omit: { companyId: true } }),
      prisma.guideDriver.findMany({ where, orderBy: [{ surnames: "asc" }, { names: "asc" }], omit: { companyId: true } }),
    ]);
    return apiSuccess({ vehicles, drivers });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

async function save(request: Request, editing: boolean) {
  try {
    requireSameOrigin(request);
    const { companyId, id: userId } = await requirePermission("catalogs.manage");
    const parsed = guideTransportSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Revisa los datos de transporte.", 400);
    const fields = parsed.data;
    const { kind, id, active } = fields;
    if (editing !== Boolean(id)) return apiError("VALIDATION_ERROR", "La referencia del registro no es válida.", 400);

    const result = await prisma.$transaction(async (tx) => {
      const where = id ? { id, companyId } : null;
      let record: { id: string; active: boolean };
      if (kind === "vehicle") {
        const { plate, description, circulationCertificate } = fields;
        const data = { plate, description, circulationCertificate, active };
        record = where ? await tx.guideVehicle.update({ where, data }) : await tx.guideVehicle.create({ data: { ...data, companyId } });
      } else {
        const { documentType, documentNumber, names, surnames, license } = fields;
        const data = { documentType, documentNumber, names, surnames, license, active };
        record = where ? await tx.guideDriver.update({ where, data }) : await tx.guideDriver.create({ data: { ...data, companyId } });
      }
      const afterData = fields.kind === "vehicle"
        ? { plate: fields.plate, description: fields.description, circulationCertificate: fields.circulationCertificate, active: fields.active }
        : { documentType: fields.documentType, documentNumber: fields.documentNumber, names: fields.names, surnames: fields.surnames, license: fields.license, active: fields.active };
      await tx.auditLog.create({ data: {
        companyId, userId, module: "catalogs", entity: kind === "vehicle" ? "GuideVehicle" : "GuideDriver",
        entityId: record.id, action: editing ? "UPDATE" : "CREATE", afterData,
      } });
      return { id: record.id };
    });
    return apiSuccess(result, editing ? 200 : 201);
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return apiError("DUPLICATE_TRANSPORT_RECORD", "Ya existe un registro con esa placa o documento.", 409);
      if (error.code === "P2025") return apiError("TRANSPORT_RECORD_NOT_FOUND", "El registro no existe.", 404);
    }
    throw error;
  }
}

export function POST(request: Request) { return save(request, false); }
export function PATCH(request: Request) { return save(request, true); }
