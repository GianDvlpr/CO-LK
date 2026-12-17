import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prepareQuotationDraft } from "@/modules/ai-chat/application/quotation-draft";

function databaseWithVariants(variants: Array<Record<string, unknown>>) {
  return {
    company: { findUnique: async () => ({ igvRate: "18" }) },
    customer: { findMany: async () => [{ id: "customer-1", code: "CLI-000001", name: "Clientes varios", priceTier: "SEMI_WHOLESALE" }] },
    currency: { findMany: async () => [{ id: "currency-1", code: "PEN", symbol: "S/", isBase: true, exchangeRates: [] }] },
    product: { findMany: async () => [{
      id: "product-1",
      code: "PROD-2026-000001",
      matrixCode: "I0034",
      name: "Suela urbana",
      wholesalePrice: "8",
      semiWholesalePrice: "10",
      retailPrice: "12",
      variants,
    }] },
  } as unknown as PrismaClient;
}

function jaguarDatabase() {
  return {
    company: { findUnique: async () => ({ igvRate: "18" }) },
    customer: { findMany: async () => [{ id: "customer-jaguar", code: "CLI-000002", name: "Calzados Jaguar S.A.C.", priceTier: "RETAIL" }] },
    currency: { findMany: async () => [{ id: "currency-1", code: "PEN", symbol: "S/", isBase: true, exchangeRates: [] }] },
    product: { findMany: async () => [{
      id: "product-924",
      code: "PROD-2026-000924",
      matrixCode: "A0924RB",
      name: "Planta 924",
      wholesalePrice: "8",
      semiWholesalePrice: "10",
      retailPrice: "12",
      variants: [34, 35, 36, 37].map((size) => ({
        id: `variant-${size}`,
        sku: `A0924RB-NEG-J${size}`,
        size: { code: `J${size}`, name: String(size), numericValue: size },
        color: { code: "NEG", name: "Negro" },
        secondaryColor: null,
      })),
    }] },
  } as unknown as PrismaClient;
}

describe("prepareQuotationDraft", () => {
  it("usa la tarifa registrada si el proveedor inventa S/ 0.01 al cotizar Jaguar", async () => {
    const result = await prepareQuotationDraft(jaguarDatabase(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      priceTier: "semimayorista",
      lines: [34, 35, 36, 37].map((size) => ({ size: `J${size}`, quantity: size < 36 ? 30 : 35, unitPrice: 0.01 })),
    }, "Prepara una cotización para Jaguar de la matriz 924, tarifa semimayorista, J34 y J35 30 pares, J36 y J37 35 pares.");

    expect(result.draft?.lines.map((line) => line.unitPrice)).toEqual(Array(4).fill("10.00000"));
    expect(result.draft?.totals.total).toBe("1534.00");
  });

  it("acepta un precio manual cuando coincide con el precio unitario escrito", async () => {
    const result = await prepareQuotationDraft(jaguarDatabase(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      lines: [{ size: "J34", quantity: 30, unitPrice: "6.50" }],
    }, "Cotiza 30 pares J34 para Jaguar, matriz 924, con precio unitario S/ 6,50.");

    expect(result.draft?.lines[0]?.unitPrice).toBe("6.50000");
  });

  it("prepara una cotización con el cliente, matriz, tallas y tarifa registrados", async () => {
    const database = databaseWithVariants([
      { id: "variant-39", sku: "I0034-NEG-D39", size: { code: "D39", name: "39" }, color: { code: "NEG", name: "Negro" }, secondaryColor: null },
      { id: "variant-40", sku: "I0034-NEG-D40", size: { code: "D40", name: "40" }, color: { code: "NEG", name: "Negro" }, secondaryColor: null },
    ]);

    const result = await prepareQuotationDraft(database, "company-1", {
      customerName: "clientes varios",
      matrixCode: "I-0034",
      lines: [{ size: "D39", quantity: 2 }, { size: "D40", quantity: 3 }],
    });

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      customer: { id: "customer-1", name: "Clientes varios" },
      product: { matrixCode: "I0034" },
      totals: { subtotal: "50.00", tax: "9.00", total: "59.00" },
      lines: [
        { productVariantId: "variant-39", quantity: "2", unitPrice: "10.00000" },
        { productVariantId: "variant-40", quantity: "3", unitPrice: "10.00000" },
      ],
    });
  });

  it("no elige arbitrariamente entre variantes de la misma talla", async () => {
    const database = databaseWithVariants([
      { id: "variant-black", sku: "I0034-NEG-D40", size: { code: "D40", name: "40" }, color: { code: "NEG", name: "Negro" }, secondaryColor: null },
      { id: "variant-brown", sku: "I0034-MAR-D40", size: { code: "D40", name: "40" }, color: { code: "MAR", name: "Marrón" }, secondaryColor: null },
    ]);

    const result = await prepareQuotationDraft(database, "company-1", {
      customerName: "Clientes varios",
      matrixCode: "I0034",
      lines: [{ size: "D40", quantity: 10 }],
    });

    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("Indica el SKU o color");
    expect(result.draft).toBeUndefined();
  });

  it("resuelve cliente, matriz abreviada, rango juvenil y tarifa semimayorista solicitada", async () => {
    const result = await prepareQuotationDraft(jaguarDatabase(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      priceTier: "SEMI_WHOLESALE",
      lines: [34, 35, 36, 37].map((size) => ({ size: String(size), quantity: 30 })),
    });

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      customer: { id: "customer-jaguar", name: "Calzados Jaguar S.A.C." },
      product: { matrixCode: "A0924RB" },
      totals: { subtotal: "1200.00", tax: "216.00", total: "1416.00" },
      lines: [
        { sku: "A0924RB-NEG-J34", size: "J34", quantity: "30", unitPrice: "10.00000" },
        { sku: "A0924RB-NEG-J35", size: "J35", quantity: "30", unitPrice: "10.00000" },
        { sku: "A0924RB-NEG-J36", size: "J36", quantity: "30", unitPrice: "10.00000" },
        { sku: "A0924RB-NEG-J37", size: "J37", quantity: "30", unitPrice: "10.00000" },
      ],
    });
  });

  it("tolera nulos, números como texto y el nombre español de la tarifa enviados por un modelo", async () => {
    const result = await prepareQuotationDraft(jaguarDatabase(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      priceTier: "semimayorista",
      currencyCode: null,
      validDays: "15",
      discountRate: null,
      lines: [
        { size: "34", quantity: "30", sku: null, primaryColor: null, secondaryColor: null, unitPrice: null },
        { size: "35", quantity: "30", sku: null, primaryColor: null, secondaryColor: null, unitPrice: null },
        { size: "36", quantity: "35", sku: null, primaryColor: null, secondaryColor: null, unitPrice: null },
        { size: "37", quantity: "35", sku: null, primaryColor: null, secondaryColor: null, unitPrice: null },
      ],
    });

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      product: { matrixCode: "A0924RB" },
      lines: [
        { size: "J34", quantity: "30", unitPrice: "10.00000" },
        { size: "J35", quantity: "30", unitPrice: "10.00000" },
        { size: "J36", quantity: "35", unitPrice: "10.00000" },
        { size: "J37", quantity: "35", unitPrice: "10.00000" },
      ],
    });
  });

  it("ignora precios cero de relleno y aplica la tarifa solicitada", async () => {
    const result = await prepareQuotationDraft(jaguarDatabase(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      priceTier: "SEMI_WHOLESALE",
      lines: [
        { size: "34", quantity: 30, unitPrice: 0 },
        { size: "35", quantity: 30, unitPrice: "0.00000" },
        { size: "36", quantity: 35, unitPrice: 0 },
        { size: "37", quantity: 35, unitPrice: "0" },
      ],
    });

    expect(result.ready).toBe(true);
    expect(result.draft?.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ size: "J34", unitPrice: "10.00000" }),
      expect.objectContaining({ size: "J35", unitPrice: "10.00000" }),
      expect.objectContaining({ size: "J36", unitPrice: "10.00000" }),
      expect.objectContaining({ size: "J37", unitPrice: "10.00000" }),
    ]));
    expect(result.draft?.totals).toEqual({ subtotal: "1300.00", tax: "234.00", total: "1534.00" });
  });
});
