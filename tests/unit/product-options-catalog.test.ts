import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/v1/catalogs/product-options/route";
import { DELETE } from "@/app/api/v1/catalogs/product-options/sizes/[id]/route";
import { POST as createFromProducts } from "@/app/api/v1/products/options/route";
import { AuthError } from "@/modules/auth/application/auth-errors";

const mocks = vi.hoisted(() => ({
  requireSameOrigin: vi.fn(),
  requirePermission: vi.fn(),
  transaction: vi.fn(),
  findSizes: vi.fn(),
  findColors: vi.fn(),
  findPlantTypes: vi.fn(),
}));

vi.mock("@/lib/database/prisma", () => ({
  prisma: { $transaction: mocks.transaction, size: { findMany: mocks.findSizes }, color: { findMany: mocks.findColors }, plantType: { findMany: mocks.findPlantTypes } },
}));
vi.mock("@/modules/auth/application/request-security", () => ({ requireSameOrigin: mocks.requireSameOrigin }));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));

const companyId = randomUUID();
const userId = randomUUID();

function createRequest(values: Record<string, unknown>) {
  return new Request("https://example.test", { method: "POST", body: JSON.stringify(values) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requirePermission.mockResolvedValue({ companyId, id: userId });
});

describe("tallas y colores de Datos maestros", () => {
  it("lista los catálogos de la empresa con permiso de lectura de Catálogos", async () => {
    mocks.transaction.mockImplementation((queries) => Promise.all(queries));
    mocks.findSizes.mockResolvedValue([{ code: "J33" }]);
    mocks.findColors.mockResolvedValue([{ code: "NEG" }]);
    mocks.findPlantTypes.mockResolvedValue([{ name: "VESTIR" }]);
    expect(await (await GET()).json()).toMatchObject({ data: { sizes: [{ code: "J33" }], colors: [{ code: "NEG" }], plantTypes: [{ name: "VESTIR" }] } });
    expect(mocks.requirePermission).toHaveBeenCalledWith("catalogs.read");
    expect(mocks.findSizes).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId } }));
    expect(mocks.findColors).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId } }));
    expect(mocks.findPlantTypes).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId } }));
  });

  it("registra tipos de planta por empresa y normaliza los nombres para detectar duplicados", async () => {
    const tx = {
      plantType: { create: vi.fn().mockResolvedValue({ id: randomUUID(), name: "Botín escolar" }) },
      auditLog: { create: vi.fn() },
      outboxEvent: { create: vi.fn() },
    };
    mocks.transaction.mockImplementation((operation) => operation(tx));
    expect((await POST(createRequest({ type: "PLANT_TYPE", name: " Botín  escolar ", companyId: randomUUID() }))).status).toBe(201);
    expect(tx.plantType.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { companyId, name: "Botín escolar", normalizedName: "BOTIN ESCOLAR" },
    }));
    expect((await POST(createRequest({ type: "PLANT_TYPE", name: "CASUAL; VESTIR" }))).status).toBe(400);
    expect(tx.plantType.create).toHaveBeenCalledOnce();
  });

  it("distingue el permiso de administración del permiso de alta rápida", async () => {
    const colorId = randomUUID();
    const tx = {
      color: { create: vi.fn().mockResolvedValue({ id: colorId, code: "NEG" }) },
      auditLog: { create: vi.fn() },
      outboxEvent: { create: vi.fn() },
    };
    mocks.transaction.mockImplementation((operation) => operation(tx));
    const input = { type: "COLOR", code: " neg ", name: "Negro", hex: "", companyId: randomUUID() };
    mocks.requirePermission.mockRejectedValueOnce(new AuthError("FORBIDDEN", "Sin permiso.", 403));

    expect((await POST(createRequest(input))).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect((await createFromProducts(createRequest(input))).status).toBe(201);
    expect(mocks.requirePermission.mock.calls).toEqual([["catalogs.manage"], ["products.create"]]);
    expect(mocks.requireSameOrigin).toHaveBeenCalledTimes(2);
    expect(tx.color.create).toHaveBeenCalledWith({ data: { companyId, code: "NEG", name: "Negro", hex: undefined } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ companyId, userId, entityId: colorId }) });
    expect(tx.outboxEvent.create).toHaveBeenCalledOnce();
  });

  it("registra una talla Bebé con su prefijo y grupo desde Catálogos", async () => {
    const id = randomUUID();
    const tx = {
      size: { create: vi.fn().mockResolvedValue({ id, code: "B20" }) },
      auditLog: { create: vi.fn() },
      outboxEvent: { create: vi.fn() },
    };
    mocks.transaction.mockImplementation((operation) => operation(tx));
    const response = await POST(createRequest({ type: "SIZE", group: "BABY", numericValue: 20 }));
    expect(response.status).toBe(201);
    expect(mocks.requirePermission).toHaveBeenCalledWith("catalogs.manage");
    expect(tx.size.create).toHaveBeenCalledWith({
      data: { companyId, code: "B20", name: "20", group: "BABY", numericValue: 20, sortOrder: 20 },
    });
  });

  it("impide borrar una talla usada al administrar el catálogo", async () => {
    const id = randomUUID();
    const tx = {
      size: { findFirst: vi.fn().mockResolvedValue({ code: "J33", group: "YOUTH" }), deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: vi.fn() },
      outboxEvent: { create: vi.fn() },
    };
    mocks.transaction.mockImplementation((operation) => operation(tx));
    const response = await DELETE(new Request("https://example.test", { method: "DELETE" }), { params: Promise.resolve({ id }) });
    expect(response.status).toBe(409);
    expect(mocks.requirePermission).toHaveBeenCalledWith("catalogs.manage");
    expect(tx.size.deleteMany).toHaveBeenCalledWith({ where: { id, companyId, group: { not: "STANDARD" }, variants: { none: {} } } });
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(tx.outboxEvent.create).not.toHaveBeenCalled();
  });
});
