import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { catalogUpdateSchema } from "@/modules/catalogs/domain/catalog-update-schema";
import { applyImport } from "@/modules/imports/application/confirm-import";
import { productPriceFields } from "@/modules/products/application/price-schema";
import { suggestedPrice } from "@/modules/products/domain/customer-pricing";

describe("tarifas por tipo de cliente", () => {
  const product = { wholesalePrice: "10.12345", semiWholesalePrice: "14.50", retailPrice: "20" };

  it("selecciona la tarifa del cliente y redondea en la moneda del documento", () => {
    expect(suggestedPrice("WHOLESALE", product, 1)).toBe(10.12345);
    expect(suggestedPrice("SEMI_WHOLESALE", product, 1)).toBe(14.5);
    expect(suggestedPrice("RETAIL", product, 1)).toBe(20);
    expect(suggestedPrice("WHOLESALE", product, "2")).toBe(5.06173);
  });

  it("distingue un precio cero de una tarifa o un tipo de cambio pendientes", () => {
    expect(suggestedPrice("RETAIL", { retailPrice: "0" }, 1)).toBe(0);
    expect(suggestedPrice(null, product, 1)).toBeUndefined();
    expect(suggestedPrice("RETAIL", { wholesalePrice: "10" }, 1)).toBeUndefined();
    expect(suggestedPrice("RETAIL", product, null)).toBeUndefined();
    expect(suggestedPrice("RETAIL", product, 0)).toBeUndefined();
  });

  it("restaura el tipo semimayorista al borrar la selección y conserva el tipo si se omite en una edición", () => {
    expect(catalogUpdateSchema.parse({ name: "Cliente", priceTier: null }).priceTier).toBe("SEMI_WHOLESALE");
    expect(catalogUpdateSchema.parse({ name: "Cliente", priceTier: "RETAIL" }).priceTier).toBe("RETAIL");
    expect(catalogUpdateSchema.parse({ name: "Cliente" }).priceTier).toBeUndefined();
  });

  it("valida los importes antes de guardarlos y permite quitar una tarifa", () => {
    const schema = z.object(productPriceFields);
    expect(schema.parse({})).toEqual({});
    expect(schema.parse({ wholesalePrice: 0, retailPrice: null })).toEqual({ wholesalePrice: "0", retailPrice: null });
    expect(schema.parse({ wholesalePrice: "10.12345" })).toEqual({ wholesalePrice: "10.12345" });
    for (const value of ["-1", "10.123456", "1000000000000", "texto"]) {
      expect(schema.safeParse({ wholesalePrice: value }).success).toBe(false);
    }
    expect(catalogUpdateSchema.safeParse({ name: "Cliente", priceTier: "SEMI_WHOLESALE" }).success).toBe(true);
    expect(catalogUpdateSchema.safeParse({ name: "Cliente", priceTier: "OTRO" }).success).toBe(false);
  });
});

describe("tarifas del Excel de productos", () => {
  function setup() {
    const update = vi.fn().mockResolvedValue({ id: "producto" });
    const updateMany = vi.fn();
    const tx = {
      product: { findUnique: async () => ({ id: "producto", matrixCode: "M001", sizeGroup: "MEN" }), update },
      inventoryItem: { updateMany },
    } as unknown as Prisma.TransactionClient;
    const importar = (...rows: Record<string, string>[]) => applyImport(tx, "products", {
      Productos: rows.map((values, i) => ({ rowNumber: i + 2, values: { producto_codigo: "PR-001", nombre: "Suela", ...values } })),
    }, "empresa", "usuario", "trabajo", "CREATE_UPDATE");
    return { importar, update, updateMany };
  }

  it("actualiza los precios informados y conserva los vacíos o ausentes", async () => {
    const { importar, update } = setup();
    await importar({ precio_mayorista: "0", precio_semimayorista: "" }, { precio_mayorista: "0.00" });
    const { data } = update.mock.calls[0]![0];
    expect(data.wholesalePrice).toBe("0");
    expect(data).not.toHaveProperty("retailPrice");
    expect(data).not.toHaveProperty("semiWholesalePrice");
  });

  it("guarda el caucho importado y lo sincroniza con el inventario terminado", async () => {
    const { importar, update, updateMany } = setup();
    await importar({ material: "rb" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ material: "RB" }),
    }));
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { componentMaterial: "RB" },
    }));
  });

  it("señala la fila y la tarifa cuando dos tallas declaran precios distintos", async () => {
    const { importar, update } = setup();
    await expect(importar({ precio_minorista: "12" }, { precio_minorista: "14" }))
      .rejects.toMatchObject({ code: "PRICE_CONFLICT", rowNumber: 3, field: "precio_minorista" });
    expect(update).not.toHaveBeenCalled();
  });
});
