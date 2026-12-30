import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/v1/products/[id]/route";

const mocks = vi.hoisted(() => ({
  requireSameOrigin: vi.fn(),
  requirePermission: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/database/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/cloudinary/server", () => ({ destroyInventoryImage: vi.fn(), destroyProductImage: vi.fn() }));
vi.mock("@/modules/auth/application/request-security", () => ({ requireSameOrigin: mocks.requireSameOrigin }));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));

function setup(productOverrides: Record<string, unknown> = {}) {
  const companyId = randomUUID();
  const userId = randomUUID();
  const productId = randomUUID();
  const typeId = randomUUID();
  const sizeId = randomUUID();
  const inventoryItemId = randomUUID();
  const variantId = randomUUID();
  const product = {
    id: productId, companyId, active: true, name: "Suela", matrixCode: "M40", material: "RB",
    wholesalePrice: null, semiWholesalePrice: null, retailPrice: null, description: null, sizeGroup: "WOMEN",
    plantTypes: [{ id: typeId }],
    variants: [{
      id: variantId, sizeId, sku: "M40-NEG-D40", active: true, insertCode: null, heelPolished: false,
      presentationCode: null, displayName: null, inventoryItemId,
      size: { id: sizeId, code: "D40", name: "40", group: "WOMEN", numericValue: 40 },
      color: { code: "NEG", name: "Negro" }, secondaryColor: null,
      inventoryItem: { type: "FINISHED_PRODUCT", code: "M40-NEG-D40", name: "Suela · 40 · Negro", componentMaterial: "RB", active: true },
    }],
    ...productOverrides,
  };
  const tx = {
    $queryRaw: vi.fn(),
    product: { findFirst: vi.fn().mockResolvedValue(product), update: vi.fn().mockResolvedValue(product) },
    plantType: { findMany: vi.fn().mockResolvedValue([{ id: typeId }]) },
    size: { findMany: vi.fn().mockResolvedValue([]) },
    inventoryItem: { update: vi.fn() },
    productVariant: { update: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  mocks.requirePermission.mockResolvedValue({ id: userId, companyId });
  mocks.transaction.mockImplementation((operation) => operation(tx));
  const body = (overrides: Record<string, unknown> = {}) => JSON.stringify({
    matrixCode: "M40", name: "Suela", description: null, material: "RB", plantTypeIds: [typeId],
    sizeGroup: "WOMEN", active: true, wholesalePrice: null, semiWholesalePrice: null, retailPrice: null, ...overrides,
  });
  const context = { params: Promise.resolve({ id: productId }) };
  const request = (overrides: Record<string, unknown> = {}) => new Request(`https://example.test/api/v1/products/${productId}`, { method: "PATCH", body: body(overrides) });
  return { tx, context, request, productId };
}

describe("editar producto", () => {
  it("no actualiza variantes ni inventario cuando nada cambia", async () => {
    const { tx, context, request } = setup();
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    expect(tx.product.update).toHaveBeenCalledOnce();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledOnce();
  });

  it("solo actualiza los nombres de inventario al cambiar el nombre del producto", async () => {
    const { tx, context, request } = setup();
    const response = await PATCH(request({ name: "Suela Nueva" }), context);
    expect(response.status).toBe(200);
    expect(tx.inventoryItem.update).toHaveBeenCalledWith({ where: { id: expect.any(String) }, data: expect.objectContaining({ name: "Suela Nueva · 40 · Negro" }) });
    expect(tx.productVariant.update).not.toHaveBeenCalled();
  });

  it("actualiza el SKU cuando cambia el código de matriz", async () => {
    const { tx, context, request } = setup();
    const response = await PATCH(request({ matrixCode: "M41" }), context);
    expect(response.status).toBe(200);
    expect(tx.inventoryItem.update).toHaveBeenCalledWith({ where: { id: expect.any(String) }, data: expect.objectContaining({ code: "M41-NEG-D40" }) });
    expect(tx.productVariant.update).toHaveBeenCalledWith({ where: { id: expect.any(String) }, data: expect.objectContaining({ sku: "M41-NEG-D40" }) });
  });
});
