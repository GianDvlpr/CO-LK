import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { applyImport } from "@/modules/imports/application/confirm-import";
import { addVariantsSchema } from "@/modules/products/application/variant-schema";
import { plantTypeIdsSchema, plantTypeReferences } from "@/modules/products/application/plant-types";
import { buildVariantCombinations, productSizeGroups } from "@/modules/products/domain/variant-combinations";

describe("rangos de variantes", () => {
  it("genera las siete variantes de Bebé y excluye la talla Niño del mismo número", () => {
    const babySizes = Array.from({ length: 7 }, (_, index) => {
      const numericValue = 20 + index;
      return { id: `B${numericValue}`, group: "BABY" as const, numericValue };
    });
    const combinations = buildVariantCombinations([...babySizes, { id: "N26", group: "CHILD", numericValue: 26 }], [
      { group: "BABY", from: 20, to: 26, colorIds: ["NEG"] },
    ]);
    expect(combinations.map(({ sizeId }) => sizeId)).toEqual(["B20", "B21", "B22", "B23", "B24", "B25", "B26"]);
  });

  it("incluye las tallas registradas del rango, distingue el grupo y omite combinaciones repetidas", () => {
    const sizes = [
      { id: "J33", group: "YOUTH", numericValue: 33 },
      { id: "J35", group: "YOUTH", numericValue: 35 },
      { id: "J36", group: "YOUTH", numericValue: 36 },
      { id: "N33", group: "CHILD", numericValue: 33 },
    ] as const;
    expect(buildVariantCombinations([...sizes], [
      { group: "YOUTH", from: 33, to: 35, colorIds: ["NEG"] },
      { group: "CHILD", from: 33, to: 33, colorIds: ["NEG"], secondaryColorId: "ROJ" },
      { group: "YOUTH", from: 35, to: 35, colorIds: ["NEG"] },
    ])).toEqual([
      { sizeId: "J33", colorId: "NEG" },
      { sizeId: "J35", colorId: "NEG" },
      { sizeId: "N33", colorId: "NEG", secondaryColorId: "ROJ" },
    ]);
    expect(productSizeGroups([...sizes], "STANDARD")).toEqual(["CHILD", "YOUTH"]);
    expect(productSizeGroups([{ group: "MEN" }, { group: "STANDARD" }], "CHILD")).toEqual(["MEN", "STANDARD"]);
  });

  it("valida unidad, stock mínimo y combinaciones antes de escribir", () => {
    const unitId = randomUUID();
    const variant = { sizeId: randomUUID(), colorId: randomUUID() };
    const anotherColor = { ...variant, secondaryColorId: randomUUID() };
    expect(addVariantsSchema.parse({ unitId, minimumStock: "2.501", variants: [variant, anotherColor] }).minimumStock).toBe("2.501");
    expect(addVariantsSchema.safeParse({ unitId, variants: [variant, variant] }).success).toBe(false);
    expect(addVariantsSchema.safeParse({ unitId, variants: [{ ...variant, secondaryColorId: variant.colorId }] }).success).toBe(false);
    expect(addVariantsSchema.safeParse({ unitId, minimumStock: "-1", variants: [variant] }).success).toBe(false);
  });
});

describe("Excel de productos con varios grupos", () => {
  it("resuelve tipos por empresa y conserva los existentes cuando la columna está vacía", async () => {
    const product = { id: "producto", name: "Suela", matrixCode: "M001" };
    const update = vi.fn().mockResolvedValue(product);
    const findMany = vi.fn().mockResolvedValue([{ id: "botin", normalizedName: "BOTIN" }, { id: "vestir", normalizedName: "VESTIR" }]);
    const tx = {
      product: { findUnique: async () => product, update },
      inventoryItem: { updateMany: vi.fn() },
      plantType: { findMany },
    } as unknown as Prisma.TransactionClient;
    const importTypes = async (...types: string[]) => applyImport(tx, "products", {
      Productos: types.map((value, index) => ({ rowNumber: index + 2, values: { producto_codigo: "PR-001", nombre: "Suela", tipos_planta: value } })),
    }, "empresa", "usuario", "trabajo", "CREATE_UPDATE");
    await importTypes("Botín; Vestir", "vestir; BOTIN");
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: "empresa", normalizedName: { in: ["BOTIN", "VESTIR"] } } }));
    expect(update.mock.calls[0][0].data.plantTypes).toEqual({ set: [{ id: "botin" }, { id: "vestir" }] });
    await importTypes("");
    expect(update.mock.calls[1][0].data).not.toHaveProperty("plantTypes");
    await expect(importTypes("Botín", "Vestir")).rejects.toMatchObject({ code: "PLANT_TYPE_CONFLICT", rowNumber: 3 });
  });

  it("agrega tallas de varios grupos al mismo producto en modo actualización", async () => {
    const product = { id: "producto", name: "Suela", matrixCode: "M001", sizeGroup: "MEN" };
    const create = vi.fn();
    const tx = {
      product: { findUnique: async () => product, update: async () => product },
      size: { findUnique: async ({ where }: { where: { companyId_code: { code: string } } }) => {
        const { code } = where.companyId_code;
        return { id: code, code, name: code.slice(1) };
      } },
      color: { findUnique: async () => ({ id: "negro", code: "NEG", name: "Negro" }) },
      unitOfMeasure: { findUnique: async () => ({ id: "par" }) },
      productVariant: { findUnique: async () => null, create },
      inventoryItem: { updateMany: async () => ({}), create: async () => ({ id: randomUUID() }) },
    } as unknown as Prisma.TransactionClient;
    const result = await applyImport(tx, "products", {
      Productos: ["B26", "D40", "C40", "C45"].map((talla, index) => ({
        rowNumber: index + 2,
        values: { producto_codigo: "PR-001", nombre: "Suela", talla, color: "NEG", unidad: "PAR" },
      })),
    }, "empresa", "usuario", "trabajo", "CREATE_UPDATE");
    expect(result.createdRecords).toBe(5);
    expect(create.mock.calls.map(([{ data }]) => [data.productId, data.sku])).toEqual([
      [product.id, "M001-NEG-B26"],
      [product.id, "M001-NEG-D40"],
      [product.id, "M001-NEG-C40"],
      [product.id, "M001-NEG-C45"],
    ]);
  });
});

it("valida las referencias de tipos de planta sin aceptar identificadores de otra empresa", async () => {
  const id = randomUUID();
  const findMany = vi.fn().mockResolvedValue([]);
  const tx = { plantType: { findMany } } as unknown as Prisma.TransactionClient;
  expect(plantTypeIdsSchema.parse([id, id.toUpperCase()])).toEqual([id]);
  expect(plantTypeIdsSchema.parse(undefined)).toBeUndefined();
  await expect(plantTypeReferences(tx, "empresa", [id])).rejects.toThrow("PRODUCT_INVALID_PLANT_TYPE");
  expect(findMany).toHaveBeenCalledWith({ where: { companyId: "empresa", id: { in: [id] } }, select: { id: true } });
});
