import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prepareSaleDraft } from "@/modules/ai-chat/application/sale-draft";

function database(unitPrice = "6.00282") {
  return {
    salesOrder: { findMany: async () => [{
      id: "order-1",
      number: "PED-2026-000123",
      customer: { id: "customer-1", code: "CLI-000073", name: "CALZADOS JAGUAR SAC" },
      pickPackOrder: {
        lines: [
          {
            packedQuantity: "30",
            salesOrderLine: {
              unitPrice,
              productVariantId: "variant-34",
              productVariant: {
                sku: "A0924RB-NEG-J34",
                product: { name: "924" },
                size: { code: "J34", name: "34" },
                color: { name: "Negro" },
                secondaryColor: null,
              },
            },
          },
          {
            packedQuantity: "35",
            salesOrderLine: {
              unitPrice,
              productVariantId: "variant-35",
              productVariant: {
                sku: "A0924RB-NEG-J35",
                product: { name: "924" },
                size: { code: "J35", name: "35" },
                color: { name: "Negro" },
                secondaryColor: null,
              },
            },
          },
        ],
      },
    }] },
    company: { findUnique: async () => ({ igvRate: "18" }) },
    currency: { findMany: async () => [{ id: "currency-pen", code: "PEN", symbol: "S/", isBase: true, exchangeRates: [] }] },
  } as unknown as PrismaClient;
}

describe("prepareSaleDraft", () => {
  it("prepara una venta a crédito con las cantidades realmente despachadas", async () => {
    const result = await prepareSaleDraft(database(), "company-1", {
      orderReferences: "PED-2026-000123",
      issueDate: "2026-12-17",
      documentType: "nota de venta",
      paymentMethod: "crédito",
    });

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      salesOrders: [{ number: "PED-2026-000123" }],
      customer: { name: "CALZADOS JAGUAR SAC" },
      currency: { code: "PEN", symbol: "S/", exchangeRate: "1" },
      documentType: "SALE_NOTE",
      paymentMethod: "CREDIT",
      issueDate: "2026-12-17",
      lines: [
        { sku: "A0924RB-NEG-J34", size: "J34", quantity: "30", unitPrice: "6.00282" },
        { sku: "A0924RB-NEG-J35", size: "J35", quantity: "35", unitPrice: "6.00282" },
      ],
      totals: { subtotal: "390.18", tax: "70.23", total: "460.41", totalPen: "460.41" },
    });
  });

  it("rechaza una venta con precios en cero", async () => {
    const result = await prepareSaleDraft(database("0"), "company-1", {
      orderReferences: ["PED-2026-000123"],
    });

    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("precio unitario cero");
  });
});
