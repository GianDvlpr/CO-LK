import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { prepareProductionDraft } from "@/modules/ai-chat/application/production-draft";

function line(size: number, quantity: string, overrides: Partial<{ matrixCode: string; productId: string; colorId: string; color: string }> = {}) {
  return {
    quantity,
    fenceItemId: "component-fence",
    toeInsertItemId: null,
    heelInsertItemId: null,
    productVariant: {
      id: `variant-${size}`,
      sku: `A0924RB-NEG-J${size}`,
      productId: overrides.productId ?? "product-924",
      product: { code: "PROD-2026-000116", matrixCode: overrides.matrixCode ?? "A0924RB", name: "924" },
      size: { code: `J${size}`, name: String(size), sortOrder: size },
      color: { id: overrides.colorId ?? "color-black", name: overrides.color ?? "Negro" },
      secondaryColor: null,
    },
  };
}

function database(lines = [line(34, "30"), line(35, "35")], numbers = ["PED-2026-000123"], status = "CONFIRMED") {
  return {
    salesOrder: { findMany: vi.fn(async () => numbers.map((number) => ({
      id: number,
      number,
      status,
      fulfillment: "TO_PRODUCE",
      customerBrandId: "brand-1",
      customer: { id: "customer-1", code: "CLI-000073", name: "CALZADOS JAGUAR SAC" },
      customerBrand: { id: "brand-1", name: "JAGUAR" },
      lines,
    }))) },
    warehouse: { findMany: vi.fn(async () => [
      { id: "warehouse-1", code: "PRINCIPAL", name: "Almacén principal" },
      { id: "warehouse-2", code: "SEC-A", name: "Sector A" },
    ]) },
    inventoryItem: { findMany: async () => [{ id: "component-fence", code: "COMP-001", name: "Cerco PVC negro" }] },
  } as unknown as PrismaClient;
}

describe("prepareProductionDraft", () => {
  it.each(["003", 3])("resuelve el correlativo %s con coincidencia exacta de sufijo", async (orderReference) => {
    const db = database(undefined, ["PED-2026-000003"]);
    const result = await prepareProductionDraft(db, "company-1", { orderReference, matrixCode: "924", warehouseCode: "SEC-A" });
    expect(db.salesOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", number: { startsWith: "PED-", endsWith: "-000003" } },
    }));
    expect(result.draft).toMatchObject({
      salesOrder: { number: "PED-2026-000003" }, warehouse: { code: "SEC-A" }, product: { matrixCode: "A0924RB" },
    });
  });

  it("pide el código completo si el correlativo existe en más de un año", async () => {
    const db = database(undefined, ["PED-2026-000003", "PED-2025-000003"]);
    const result = await prepareProductionDraft(db, "company-1", { orderReference: "003" });
    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("PED-2026-000003, PED-2025-000003");
    expect(db.warehouse.findMany).not.toHaveBeenCalled();
  });

  it("identifica un pedido existente en borrador y pide confirmarlo", async () => {
    const result = await prepareProductionDraft(database(undefined, ["PED-2026-000003"], "DRAFT"), "company-1", { orderReference: "003" });
    expect(result.ready).toBe(false);
    expect(result.issues[0]).toMatch(/PED-2026-000003.*borrador.*Confírmalo/);
  });

  it("identifica un pedido existente cuyas líneas ya están asignadas", async () => {
    const result = await prepareProductionDraft(database([], ["PED-2026-000003"]), "company-1", { orderReference: "PED-2026-000003" });
    expect(result.ready).toBe(false);
    expect(result.issues[0]).toMatch(/PED-2026-000003.*no tiene líneas pendientes/);
  });

  it("prepara una orden borrador por las tallas pendientes del pedido", async () => {
    const result = await prepareProductionDraft(database(), "company-1", {
      orderReference: "PED-2026-000123",
      matrixCode: "924",
      plannedAt: "2026-12-17",
    });

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      salesOrder: { number: "PED-2026-000123", customer: { name: "CALZADOS JAGUAR SAC" } },
      warehouse: { code: "PRINCIPAL" },
      product: { matrixCode: "A0924RB" },
      plannedAt: "2026-12-17",
      priority: 2,
      color: "Negro",
      totalPairs: "65",
      lines: [
        { size: "J34", requestedPairs: "30" },
        { size: "J35", requestedPairs: "35" },
      ],
      components: [{ componentType: "CERCO_VIRA", quantity: "65", name: "Cerco PVC negro" }],
    });
  });

  it("solicita la matriz cuando el pedido contiene combinaciones incompatibles", async () => {
    const result = await prepareProductionDraft(database([
      line(34, "30"),
      line(36, "20", { matrixCode: "A0950TR", productId: "product-950" }),
    ]), "company-1", { orderReference: "PED-2026-000123" });

    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("varias combinaciones");
    expect(result.candidates?.groups).toHaveLength(2);
  });
});
