import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prepareOrderDraft } from "@/modules/ai-chat/application/order-draft";

function database() {
  return {
    company: { findUnique: async () => ({ igvRate: "18" }) },
    customer: { findMany: async () => [{ id: "customer-jaguar", code: "CLI-000073", name: "CALZADOS JAGUAR SAC", priceTier: "SEMI_WHOLESALE" }] },
    currency: { findMany: async () => [{ id: "currency-pen", code: "PEN", symbol: "S/", isBase: true, exchangeRates: [] }] },
    product: { findMany: async () => [{
      id: "product-924",
      code: "PROD-2026-000116",
      matrixCode: "A0924RB",
      name: "924",
      wholesalePrice: "5.5",
      semiWholesalePrice: "6.00282",
      retailPrice: "7",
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

describe("prepareOrderDraft", () => {
  it("prepara un pedido para producir con matriz abreviada, rango y tarifa registrada", async () => {
    const result = await prepareOrderDraft(database(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      priceTier: "semimayorista",
      fulfillment: "para producir",
      lines: [
        { size: "34", quantity: 30, unitPrice: 0 },
        { size: "35", quantity: 30, unitPrice: 0.01 },
        { size: "36", quantity: 35 },
        { size: "37", quantity: 35 },
      ],
    }, "Prepara pedido para Jaguar de la matriz 924 con tarifa semimayorista.");

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      customer: { code: "CLI-000073", name: "CALZADOS JAGUAR SAC" },
      product: { matrixCode: "A0924RB" },
      fulfillment: "TO_PRODUCE",
      currency: { code: "PEN", symbol: "S/" },
      total: "780.37",
      lines: [
        { size: "J34", quantity: "30", unitPrice: "6.00282" },
        { size: "J35", quantity: "30", unitPrice: "6.00282" },
        { size: "J36", quantity: "35", unitPrice: "6.00282" },
        { size: "J37", quantity: "35", unitPrice: "6.00282" },
      ],
    });
  });

  it("rechaza una fecha prometida anterior al pedido", async () => {
    const result = await prepareOrderDraft(database(), "company-1", {
      customerName: "Jaguar",
      matrixCode: "924",
      requestedAt: "2026-12-20",
      promisedAt: "2026-12-19",
      lines: [{ size: "34", quantity: 30 }],
    });

    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("fecha prometida");
  });
});
