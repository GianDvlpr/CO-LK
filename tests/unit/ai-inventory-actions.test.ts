import { describe, expect, it, vi } from "vitest";
import { inventoryToolPermissions, isInventoryPreview, prepareInventoryOperation } from "@/modules/ai-chat/application/inventory-actions";

type Database = Parameters<typeof prepareInventoryOperation>[0];
const warehouse = { code: "SEC-A", name: "Sector A", active: true };
const material = { id: "material-1", itemId: "item-1", plannedQuantity: "5", consumedQuantity: "5",
  item: { code: "MP-1", name: "Caucho", unit: { code: "KG" } } };
const production = {
  id: "order-1", number: "OP-2026-000003", status: "DRAFT", warehouseId: "warehouse-1", warehouse,
  recipeVersionId: "recipe-1", secondaryRecipeVersionId: null, materials: [material], targetType: "PRODUCT",
  productVariantId: "variant-1", plannedQuantity: "30", sizeProgram: [{ productVariantId: "variant-1", requestedPairs: 30 }],
};
const variant = { id: "variant-1", sku: "A0924RB-NEG-J34", inventoryItemId: "finished-1", size: { code: "J34" } };
const order = {
  id: "pedido-1", number: "PED-2026-000003", status: "READY", updatedAt: new Date("2026-12-01"),
  fulfillment: "TO_PRODUCE", pickPackOrder: { id: "pack-1", number: "PP-1", status: "READY", warehouseId: "warehouse-1", warehouse, updatedAt: new Date("2026-12-01") },
  lines: [{ quantity: "30", productVariant: variant, productionOrder: { number: production.number, status: "COMPLETED" },
    pickPackLine: { pickedQuantity: "28", packedQuantity: "28" } }],
};

function fixture(options: { op?: Partial<typeof production>; available?: string; reserved?: string; packed?: string } = {}) {
  return {
    productionOrder: { findMany: vi.fn().mockResolvedValue([{ ...production, ...options.op }]) },
    salesOrder: { findMany: vi.fn().mockResolvedValue([{ ...order, lines: [{ ...order.lines[0], pickPackLine: {
      ...order.lines[0].pickPackLine, packedQuantity: options.packed ?? "28",
    } }] }]) },
    stockBalance: { findMany: vi.fn().mockResolvedValue([
      { itemId: "item-1", onHandQuantity: options.available ?? "10", reservedQuantity: "0" },
      { itemId: "finished-1", onHandQuantity: "30", reservedQuantity: "0" },
    ]) },
    stockReservation: { findMany: vi.fn().mockResolvedValue([{ itemId: "item-1", quantity: options.reserved ?? "5" }]) },
    productVariant: { findMany: vi.fn().mockResolvedValue([variant]) },
  } as unknown as Database;
}

describe("acciones y consultas operativas de inventario desde el chat", () => {
  it("resuelve la orden por correlativo y muestra almacén y materiales de la reserva", async () => {
    const db = fixture();
    const result = await prepareInventoryOperation(db, "company-1", "prepare_production_release", { reference: "0003" });
    expect(db.productionOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", number: { startsWith: "OP-", endsWith: "-000003" } },
    }));
    expect(result).toMatchObject({ draft: { action: "release", warehouse: "SEC-A · Sector A", lines: [{ detail: "5 KG a reservar · 10 disponibles" }] } });
  });

  it("informa el faltante y omite la tarjeta cuando el saldo no alcanza", async () => {
    const db = fixture({ available: "3" });
    await expect(prepareInventoryOperation(db, "company-1", "check_production_materials", { reference: "0003" })).resolves.toMatchObject({
      materials: [{ missingToRelease: "2" }],
    });
    const result = await prepareInventoryOperation(db, "company-1", "prepare_production_release", { reference: "0003" });
    expect(isInventoryPreview(result)).toBe(false);
    expect(result).toMatchObject({ issues: [expect.any(String), expect.stringContaining("faltan 2 KG")] });
  });

  it("proyecta el consumo de la orden liberada y exige su reserva", async () => {
    const call = (reserved: string) => prepareInventoryOperation(fixture({ op: { status: "RELEASED" }, reserved }), "company-1", "prepare_production_start", { reference: "0003" });
    expect(await call("5")).toMatchObject({ draft: { action: "start", lines: [{ detail: "5 KG a consumir · 5 reservados" }] } });
    expect(isInventoryPreview(await call("3"))).toBe(false);
  });

  it("exige merma explícita y calcula la diferencia por talla", async () => {
    const db = fixture({ op: { status: "IN_PROGRESS" } });
    const input = { reference: "0003", outputs: [{ variant: "J34", quantity: "28" }] };
    expect(isInventoryPreview(await prepareInventoryOperation(db, "company-1", "prepare_production_completion", input))).toBe(false);
    const result = await prepareInventoryOperation(db, "company-1", "prepare_production_completion", { ...input, waste: [{ material: "MP-1", quantity: "0,5" }] });
    expect(result).toMatchObject({ draft: { lines: [{ detail: "28 / 30 pares · diferencia 2" }, { detail: "0.5 KG" }] },
      write: { outputs: [{ productVariantId: "variant-1", quantity: "28" }], waste: [{ productionMaterialId: "material-1", quantity: "0.5" }] } });
  });

  it("distingue pares pendientes de empacar de los que salen y detecta cambios de cantidad", async () => {
    const db = fixture();
    const input = { reference: "0003" };
    await expect(prepareInventoryOperation(db, "company-1", "check_order_progress", input)).resolves.toMatchObject({
      nextStep: "Despachar el pedido.", lines: [{ packed: "28", pendingToPack: "2" }],
    });
    const original = await prepareInventoryOperation(db, "company-1", "prepare_order_dispatch", input);
    const changed = await prepareInventoryOperation(fixture({ packed: "27" }), "company-1", "prepare_order_dispatch", input);
    expect(isInventoryPreview(original) && isInventoryPreview(changed) && original.draft.revision !== changed.draft.revision).toBe(true);
    expect(original).toMatchObject({ draft: { action: "dispatch", lines: [{ detail: "28 pares empacados" }] } });
    expect(inventoryToolPermissions("check_order_progress")).toContain("pick_pack.read");
  });
});
