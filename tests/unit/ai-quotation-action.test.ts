import { Prisma, type PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { prepareQuotationAction } from "@/modules/ai-chat/application/quotation-action";
import { convertQuotationToOrder, transitionQuotation } from "@/modules/quotations/application/quotation-service";

const quotation = {
  id: "quote-1", number: "COT-2026-000003", status: "SENT", salesOrder: null,
  validUntil: new Date("2099-12-31"), updatedAt: new Date("2026-12-18T15:00:00Z"),
  exchangeRate: new Prisma.Decimal("3.5"), discountRate: new Prisma.Decimal("10"), taxRate: new Prisma.Decimal("18"),
  currency: { code: "USD" }, customer: { code: "CLI-42", name: "Cliente de prueba" },
  lines: [{ quantity: new Prisma.Decimal(2), unitPrice: new Prisma.Decimal("2.12345"),
    productVariant: { sku: "A0924RB-NEG-J34", active: true, product: { active: true } } }],
};

function database(...rows: unknown[]) {
  return { quotation: { findMany: vi.fn().mockResolvedValue(rows) } } as unknown as PrismaClient;
}

describe("acciones de cotización desde el asistente", () => {
  it("prepara la aprobación por correlativo dentro de la empresa y calcula el total de la cotización", async () => {
    const db = database(quotation);
    const result = await prepareQuotationAction(db, "company-1", "approve", { quotationReference: "0003" });
    expect(db.quotation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", number: { startsWith: "COT-", endsWith: "-000003" } },
    }));
    expect(result).toMatchObject({ ready: true, draft: { action: "approve", currencyCode: "USD", total: "4.52" } });
  });

  it("muestra los mismos precios netos en soles que usará el pedido", async () => {
    const result = await prepareQuotationAction(database({ ...quotation, status: "APPROVED" }), "company-1", "convert", { quotationReference: quotation.number });
    expect(result).toMatchObject({ ready: true, draft: { action: "convert", currencyCode: "PEN", total: "13.38", lines: [{ quantity: "2", unitPrice: "6.68887" }] } });
  });

  it("bloquea la conversión antes de aprobar o cuando ya existe un pedido", async () => {
    const input = { quotationReference: "0003" };
    await expect(prepareQuotationAction(database(quotation), "company-1", "convert", input)).resolves.toMatchObject({
      ready: false, issues: [expect.stringContaining("Aprueba primero")],
    });
    const converted = { ...quotation, status: "CONVERTED", salesOrder: { number: "PED-2026-000009" } };
    await expect(prepareQuotationAction(database(converted), "company-1", "convert", input)).resolves.toMatchObject({
      ready: false, issues: [expect.stringContaining("PED-2026-000009")],
    });
  });

  it("rechaza una aprobación vencida y pide el código completo ante ambigüedad", async () => {
    const input = { quotationReference: "0003" };
    await expect(prepareQuotationAction(database({ ...quotation, validUntil: new Date("2000-01-01") }), "company-1", "approve", input)).resolves.toMatchObject({
      ready: false, issues: [expect.stringContaining("vencida")],
    });
    await expect(prepareQuotationAction(database(quotation, { ...quotation, number: "COT-2025-000003" }), "company-1", "approve", input)).resolves.toMatchObject({
      ready: false, issues: [expect.stringContaining("código completo")],
    });
  });

  it.each(["approve", "convert"])("bloquea la escritura de %s si cambió la revisión", async (action) => {
    const update = vi.fn();
    const create = vi.fn();
    const db = { $transaction: (callback: (tx: unknown) => unknown) => callback({
      $queryRaw: vi.fn(), quotation: { findFirst: vi.fn().mockResolvedValue(quotation), update }, salesOrder: { create },
    }) } as unknown as PrismaClient;
    const command = { companyId: "company-1", userId: "user-1", quotationId: quotation.id, expectedUpdatedAt: new Date("2026-12-18T14:59:00Z") };
    const result = action === "approve" ? transitionQuotation(db, { ...command, transition: "approve" }) : convertQuotationToOrder(db, command);
    await expect(result).rejects.toMatchObject({ code: "QUOTATION_CHANGED" });
    expect(update).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
