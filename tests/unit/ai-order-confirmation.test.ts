import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { prepareOrderConfirmation } from "@/modules/ai-chat/application/order-confirmation";
import { confirmSalesOrder } from "@/modules/orders/application/order-service";

const order = {
  id: "order-1", number: "PED-2026-000003", status: "DRAFT", fulfillment: "TO_PRODUCE",
  updatedAt: new Date("2026-12-18T15:00:00Z"), customer: { code: "CLI-42", name: "Cliente de prueba" },
  lines: [{ quantity: "1" }, { quantity: "2" }],
};

describe("confirmación de pedidos desde el asistente", () => {
  it("prepara una vista previa sin escritura con el correlativo abreviado de la empresa", async () => {
    const findMany = vi.fn().mockResolvedValue([order]);
    const db = { salesOrder: { findMany } } as unknown as PrismaClient;
    const result = await prepareOrderConfirmation(db, "company-1", { orderReference: "0003" });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", number: { startsWith: "PED-", endsWith: "-000003" } },
    }));
    expect(result).toMatchObject({
      ready: true, draft: { number: order.number, fulfillment: "TO_PRODUCE", totalPairs: "3", updatedAt: order.updatedAt.toISOString() },
    });
  });

  it("pide el código completo aunque solo una coincidencia esté en borrador", async () => {
    const db = { salesOrder: { findMany: vi.fn().mockResolvedValue([order, { ...order, number: "PED-2025-000003", status: "CANCELLED" }]) } } as unknown as PrismaClient;
    expect(await prepareOrderConfirmation(db, "company-1", { orderReference: "0003" })).toMatchObject({
      ready: false, issues: [expect.stringContaining("PED-2025-000003")],
    });
  });

  it("informa que el pedido ya está confirmado", async () => {
    const db = { salesOrder: { findMany: vi.fn().mockResolvedValue([{ ...order, status: "CONFIRMED" }]) } } as unknown as PrismaClient;
    expect(await prepareOrderConfirmation(db, "company-1", { orderReference: order.number })).toMatchObject({
      ready: false, issues: [expect.stringContaining("ya está confirmado")],
    });
  });

  it("impide reservar stock o confirmar si el pedido cambió tras la vista previa", async () => {
    const update = vi.fn();
    const warehouseLookup = vi.fn();
    const db = {
      $transaction: (callback: (tx: unknown) => unknown) => callback({
        $queryRaw: vi.fn(), salesOrder: { findFirst: vi.fn().mockResolvedValue({ ...order, fulfillment: "FROM_STOCK" }), update },
        warehouse: { findFirst: warehouseLookup },
      }),
    } as unknown as PrismaClient;
    await expect(confirmSalesOrder(db, {
      companyId: "company-1", userId: "user-1", orderId: order.id, expectedUpdatedAt: new Date("2026-12-18T14:59:00Z"),
    })).rejects.toMatchObject({ code: "ORDER_CHANGED" });
    expect(update).not.toHaveBeenCalled();
    expect(warehouseLookup).not.toHaveBeenCalled();
  });
});
