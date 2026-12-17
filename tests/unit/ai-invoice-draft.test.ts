import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { prepareInvoiceDraft } from "@/modules/ai-chat/application/invoice-draft";

function database(dueDate: Date | null = new Date("2026-12-31T00:00:00.000Z")) {
  return {
    sale: { findMany: async () => [{
      id: "sale-1",
      number: "VTA-2026-000123",
      documentType: "SALE_NOTE",
      documentSeries: null,
      issueDate: new Date("2026-12-17T00:00:00.000Z"),
      dueDate,
      discountRate: new Decimal(0),
      taxRate: new Decimal(18),
      exchangeRate: new Decimal(1),
      paymentMethod: "CREDIT",
      customer: { id: "customer-1", code: "CLI-000073", name: "CALZADOS JAGUAR SAC", documentType: "RUC", taxId: "20123456789", fiscalAddress: "Lima" },
      company: { taxId: "20613343769" },
      currency: { code: "PEN", symbol: "S/" },
      salesOrders: [{ salesOrder: { number: "PED-2026-000123" } }],
      electronicDocuments: [],
      lines: [{
        quantity: new Decimal(30),
        unitPrice: new Decimal("6.00282"),
        productVariant: {
          sku: "A0924RB-NEG-J34",
          product: { name: "924" },
          size: { code: "J34", name: "34" },
          color: { name: "Negro" },
          secondaryColor: null,
        },
      }],
    }] },
  } as unknown as PrismaClient;
}

const readSeries = async () => [{
  id: 1,
  tipo: "Factura",
  tipo_documento: "01",
  serie: "F001",
  correlativo: 9,
  siguiente_numero: "F001-10",
  sucursal: { id: 1, nombre: "Principal", cod_local: "0000" },
  activo: true,
}];

describe("prepareInvoiceDraft", () => {
  it("prepara la factura de una venta con RUC, vencimiento y serie activa", async () => {
    const result = await prepareInvoiceDraft(database(), "company-1", {
      saleReference: "VTA-2026-000123",
    }, readSeries);

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      sale: { number: "VTA-2026-000123" },
      customer: { name: "CALZADOS JAGUAR SAC", taxId: "20123456789" },
      series: { code: "F001", nextNumber: "F001-10" },
      issueDate: "2026-12-17",
      dueDate: "2026-12-31",
      paymentMethod: "CREDIT",
      currency: { code: "PEN", symbol: "S/" },
      lines: [{ sku: "A0924RB-NEG-J34", size: "J34", quantity: "30", unitPrice: "6.00282" }],
      totals: { subtotal: "180.08", tax: "32.41", total: "212.49" },
    });
  });

  it("rechaza una factura a crédito sin vencimiento", async () => {
    const result = await prepareInvoiceDraft(database(null), "company-1", {
      saleReference: "VTA-2026-000123",
    }, readSeries);

    expect(result.ready).toBe(false);
    expect(result.issues[0]).toContain("fecha de vencimiento");
  });
});
