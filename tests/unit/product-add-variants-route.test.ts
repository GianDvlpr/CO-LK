import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/products/[id]/variants/route";

const mocks = vi.hoisted(() => ({
  requireSameOrigin: vi.fn(),
  requirePermission: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/database/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/modules/auth/application/request-security", () => ({ requireSameOrigin: mocks.requireSameOrigin }));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));

describe("agregar variantes desde Productos", () => {
  it("conserva la combinación anterior y registra inventario y auditoría solo para la nueva", async () => {
    const companyId = randomUUID();
    const userId = randomUUID();
    const productId = randomUUID();
    const unitId = randomUUID();
    const colorId = randomUUID();
    const existing = { sizeId: randomUUID(), colorId, secondaryColorId: null, inventoryItem: { type: "FINISHED_PRODUCT" } };
    const newSize = { id: randomUUID(), group: "WOMEN", code: "D40", name: "40" };
    const product = { id: productId, companyId, name: "Suela", matrixCode: "M40", material: "RB", active: true, variants: [existing] };
    const tx = {
      $queryRaw: vi.fn(),
      product: { findFirst: vi.fn().mockResolvedValue(product), update: vi.fn() },
      unitOfMeasure: { findFirst: vi.fn().mockResolvedValue({ id: unitId }) },
      size: { findMany: vi.fn().mockResolvedValue([newSize]) },
      color: { findMany: vi.fn().mockResolvedValue([{ id: colorId, code: "NEG", name: "Negro" }]) },
      inventoryItem: { createMany: vi.fn() },
      productVariant: { createMany: vi.fn() },
      auditLog: { create: vi.fn() },
      outboxEvent: { create: vi.fn() },
    };
    mocks.requirePermission.mockResolvedValue({ id: userId, companyId });
    mocks.transaction.mockImplementation((operation) => operation(tx));
    const request = () => new Request(`https://example.test/api/v1/products/${productId}/variants`, {
      method: "POST",
      body: JSON.stringify({ unitId, minimumStock: "2.5", variants: [
        { sizeId: existing.sizeId, colorId },
        { sizeId: newSize.id, colorId },
      ] }),
    });
    const context = { params: Promise.resolve({ id: productId }) };

    const response = await POST(request(), context);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ data: { created: 1, skipped: 1 } });
    expect(mocks.requireSameOrigin).toHaveBeenCalled();
    expect(mocks.requirePermission).toHaveBeenCalledWith("products.update");
    expect(tx.product.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: productId, companyId } }));
    expect(tx.inventoryItem.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      companyId, code: "M40-NEG-D40", unitId, minimumStock: "2.5", componentMaterial: "RB",
    })] });
    expect(tx.productVariant.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ sizeId: newSize.id, sku: "M40-NEG-D40" })] });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ companyId, userId, action: "ADD_VARIANTS" }) });
    expect(tx.outboxEvent.create).toHaveBeenCalledOnce();

    product.variants.push({ ...existing, sizeId: newSize.id });
    const repeated = await POST(request(), context);
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toMatchObject({ data: { created: 0, skipped: 2 } });
    expect(tx.inventoryItem.createMany).toHaveBeenCalledOnce();
    expect(tx.auditLog.create).toHaveBeenCalledOnce();
  });
});
