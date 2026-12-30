import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(), requireSameOrigin: vi.fn(), transaction: vi.fn(), audit: vi.fn(),
  vehicleList: vi.fn(), driverList: vi.fn(), createVehicle: vi.fn(), updateDriver: vi.fn(),
}));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/modules/auth/application/request-security", () => ({ requireSameOrigin: mocks.requireSameOrigin }));
vi.mock("@/lib/database/prisma", () => ({ prisma: {
  $transaction: mocks.transaction,
  guideVehicle: { findMany: mocks.vehicleList },
  guideDriver: { findMany: mocks.driverList },
} }));

import { GET, PATCH, POST } from "@/app/api/v1/catalogs/guide-transport/route";
import { AuthError } from "@/modules/auth/application/auth-errors";

const url = "https://example.test/api/v1/catalogs/guide-transport";
const id = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const driver = { kind: "driver", active: false, names: "Ana", surnames: "Pérez", documentType: "1", documentNumber: "12345678", license: "b12345678" };
const write = (method: "POST" | "PATCH", body: Record<string, unknown>) => new Request(url, { method, body: JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requirePermission.mockResolvedValue({ companyId: "company-a", id: "user-a" });
  mocks.transaction.mockImplementation((fn) => typeof fn === "function" ? fn({
    guideVehicle: { create: mocks.createVehicle }, guideDriver: { update: mocks.updateDriver }, auditLog: { create: mocks.audit },
  }) : Promise.all(fn));
  mocks.vehicleList.mockResolvedValue([]);
  mocks.driverList.mockResolvedValue([]);
  mocks.createVehicle.mockResolvedValue({ id, active: true });
  mocks.updateDriver.mockResolvedValue({ id, active: false });
});

describe("catálogos de transporte para guías", () => {
  it("permite a quien emite guías consultar solo registros activos de su empresa", async () => {
    expect((await GET(new Request(`${url}?options=1`))).status).toBe(200);
    expect(mocks.requirePermission).toHaveBeenCalledWith("sales.issue");
    for (const list of [mocks.vehicleList, mocks.driverList]) {
      expect(list).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: "company-a", active: true } }));
    }
  });

  it("usa el permiso de catálogos para listar también los inactivos", async () => {
    expect((await GET(new Request(url))).status).toBe(200);
    expect(mocks.requirePermission).toHaveBeenCalledWith("catalogs.read");
    expect(mocks.vehicleList).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: "company-a", active: undefined } }));
  });

  it("normaliza placas y toma la empresa desde la sesión al crear", async () => {
    const request = write("POST", { kind: "vehicle", plate: " abc-123 ", active: true, companyId: "company-b" });
    expect((await POST(request)).status).toBe(201);
    expect(mocks.requireSameOrigin).toHaveBeenCalledWith(request);
    expect(mocks.requirePermission).toHaveBeenCalledWith("catalogs.manage");
    expect(mocks.createVehicle).toHaveBeenCalledWith({ data: { companyId: "company-a", plate: "ABC123", description: null, circulationCertificate: null, active: true } });
  });

  it("limita la edición a la empresa y audita la inactivación", async () => {
    expect((await PATCH(write("PATCH", { ...driver, id }))).status).toBe(200);
    expect(mocks.updateDriver).toHaveBeenCalledWith({ where: { companyId: "company-a", id }, data: expect.objectContaining({ license: "B12345678", active: false }) });
    expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
      companyId: "company-a", userId: "user-a", entityId: id, action: "UPDATE",
      afterData: { documentType: "1", documentNumber: "12345678", names: "Ana", surnames: "Pérez", license: "B12345678", active: false },
    }) });
  });

  it("rechaza tanto una escritura sin permiso como un DNI inválido", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new AuthError("FORBIDDEN", "Sin acceso.", 403));
    expect((await PATCH(write("PATCH", { ...driver, id }))).status).toBe(403);
    expect((await PATCH(write("PATCH", { ...driver, id, documentNumber: "12345" }))).status).toBe(400);
    expect(mocks.updateDriver).not.toHaveBeenCalled();
  });
});
