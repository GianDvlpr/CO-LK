import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { applyImport } from "@/modules/imports/application/confirm-import";

import { createWorkbook, validateWorkbook, workbookSpecs } from "@/modules/imports/application/workbook";

describe("inventory import warehouse assignment", () => {
  it("asigna PRINCIPAL a una materia prima existente que todavía no tiene sector", async () => {
    const update = vi.fn(async ({ data }) => ({ id: "item-1", code: "MP-000001", lotTrackingMode: "NONE", ...data }));
    const upsert = vi.fn(async () => ({ id: "warehouse-principal", code: "PRINCIPAL", active: true }));
    const tx = {
      supplier: { findMany: vi.fn(async () => [{ id: "supplier-1", name: "Proveedor Uno" }]) },
      currency: { findMany: vi.fn(async () => [{ id: "currency-1", code: "PEN", name: "Sol" }]) },
      company: { findUniqueOrThrow: vi.fn(async () => ({ igvRate: { toString: () => "18" } })) },
      inventoryItem: {
        findUnique: vi.fn(async () => ({
          id: "item-1", code: "MP-000001", defaultWarehouseId: null,
          defaultPresentationType: null, defaultPresentationContent: null,
          supplierProductCode: null, referenceNetPrice: null, referenceTaxRate: null,
        })),
        update,
      },
      unitOfMeasure: { findUnique: vi.fn(async () => ({ id: "unit-1", code: "KG" })) },
      warehouse: { upsert },
    } as unknown as Prisma.TransactionClient;

    const result = await applyImport(tx, "inventory", {
      "Almacén": [{
        rowNumber: 2,
        values: {
          codigo: "MP-000001", nombre: "PVC", tipo_item: "MATERIA_PRIMA",
          proveedor_nombre: "Proveedor Uno", moneda: "PEN", unidad_base: "KG",
          modo_lote: "NONE", stock_minimo: "0", activo: "SI", almacen_codigo: "",
        },
      }],
    }, "company-1", "user-1", "job-1", "CREATE_UPDATE");

    expect(result).toEqual({ createdRecords: 1, skippedRecords: 0 });
    expect(upsert).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ defaultWarehouseId: "warehouse-principal" }),
    }));
  });
});

describe("productos terminados en el Excel de Almacén", () => {
  const sku = "M001-NEG-C40";
  function context(existingType?: string, existingMaterial = "PVC") {
    const update = vi.fn(async () => ({ id: "item", code: sku }));
    const tx = {
      supplier: { findMany: async () => [] }, currency: { findMany: async () => [] },
      company: { findUniqueOrThrow: async () => ({ igvRate: 18 }) },
      unitOfMeasure: { findUnique: async () => ({ id: "par" }) },
      inventoryItem: { findUnique: async () => existingType ? { id: "item", type: existingType, code: sku, componentMaterial: existingMaterial } : null, update },
    } as unknown as Prisma.TransactionClient;
    return { tx, update };
  }
  it.each(["PVC", "RB", ""])("reimporta el reporte conservando la variante con material '%s'", async (material) => {
    const { tx, update } = context("FINISHED_PRODUCT", material || "RB");
    const values: Record<string, string> = { codigo: sku, nombre: "Suela", tipo_item: "PRODUCTO_TERMINADO", unidad_base: "PAR", material_componente: material, stock_minimo: "5" };
    const columns = workbookSpecs.inventory.sheets[0]!.columns;
    const bytes = await createWorkbook("inventory", { "Almacén": [columns.map((key) => values[key] ?? null)] }, { fileKind: "REPORT" });
    const parsed = await validateWorkbook("inventory", bytes as ArrayBuffer);
    expect(parsed.errors).toEqual([]);
    await applyImport(tx, "inventory", parsed.data, "empresa", "usuario", "trabajo", "CREATE_UPDATE");
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "item" }, data: expect.objectContaining({
      componentMaterial: undefined, active: undefined, unitId: undefined, name: undefined, minimumStock: "5",
    }) }));
  });
  it.each([
    [undefined, "PRODUCTO_TERMINADO", ""],
    ["COMPONENT", "PRODUCTO_TERMINADO", ""],
    ["FINISHED_PRODUCT", "MATERIA_PRIMA", ""],
    ["FINISHED_PRODUCT", "PRODUCTO_TERMINADO", "EVA"],
    ["COMPONENT", "COMPONENTE", "RB"],
  ])("rechaza el alta, la reclasificación o el cambio de material desde Almacén (%s, %s, %s)", async (previous, next, material) => {
    const { tx, update } = context(previous);
    const values = { codigo: previous ? sku : "", nombre: "Suela", tipo_item: next!, unidad_base: "PAR", material_componente: material! };
    await expect(applyImport(tx, "inventory", { "Almacén": [{ rowNumber: 2, values }] }, "empresa", "usuario", "trabajo"))
      .rejects.toMatchObject({ rowNumber: 2, field: material ? "material_componente" : "tipo_item" });
    expect(update).not.toHaveBeenCalled();
  });
});
