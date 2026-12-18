import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { searchOperations } from "@/modules/ai-chat/application/operational-search";

const jaguar = { id: "jaguar-id", code: "CLI-000073", name: "CALZADOS JAGUAR SAC" };

describe("consultas operativas del asistente", () => {
  it("resuelve Jaguar y consulta pedidos pendientes de la misma empresa sin recortar por fecha", async () => {
    const findCustomers = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([jaguar]);
    const count = vi.fn().mockResolvedValue(12);
    const findMany = vi.fn().mockResolvedValue([{
      number: "PED-2026-000123", status: "READY", fulfillment: "TO_PRODUCE",
      requestedAt: new Date("2026-12-17"), promisedAt: null, customer: jaguar,
    }]);
    const db = { customer: { findMany: findCustomers }, salesOrder: { count, findMany } } as unknown as PrismaClient;
    const response = await searchOperations(db, "company-1", "search_orders", { customer: "Jaguar", status: "PENDING", limit: 1 });
    const where = {
      companyId: "company-1", customerId: jaguar.id, requestedAt: undefined,
      status: { notIn: ["CANCELLED", "DISPATCHED"] },
    };
    expect(findCustomers).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { companyId: "company-1", name: { contains: "Jaguar", mode: "insensitive" } },
    }));
    expect(count).toHaveBeenCalledWith({ where: expect.objectContaining(where) });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining(where), take: 1 }));
    expect(response).toMatchObject({ total: 12, shown: 1, items: [{ number: "PED-2026-000123", requestedAt: "2026-12-17" }] });
  });

  it("pide desambiguar el cliente antes de consultar operaciones", async () => {
    const count = vi.fn();
    const db = {
      customer: { findMany: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([jaguar, { ...jaguar, id: "other", code: "CLI-000074" }]) },
      quotation: { count },
    } as unknown as PrismaClient;
    const response = await searchOperations(db, "company-1", "search_quotations", { customer: "Jaguar" });
    expect(response).toMatchObject({ customerResolution: "AMBIGUOUS", candidates: [{ code: "CLI-000073" }, { code: "CLI-000074" }] });
    expect(count).not.toHaveBeenCalled();
  });

  it("filtra cotizaciones enviadas y vigentes cuando están pendientes de aprobación", async () => {
    const count = vi.fn().mockResolvedValue(0);
    const db = { quotation: { count, findMany: vi.fn().mockResolvedValue([]) } } as unknown as PrismaClient;
    await searchOperations(db, "company-1", "search_quotations", { status: "AWAITING_APPROVAL", customer: null });
    expect(count).toHaveBeenCalledWith({ where: expect.objectContaining({
      status: "SENT", salesOrderId: null, validUntil: { gte: expect.any(Date) },
    }) });
  });

  it("busca producción pendiente por el pedido vinculado en la misma empresa", async () => {
    const count = vi.fn().mockResolvedValue(0);
    const db = { productionOrder: { count, findMany: vi.fn().mockResolvedValue([]) } } as unknown as PrismaClient;
    await searchOperations(db, "company-1", "search_production", { code: "PED-2026-000123", status: "PENDING" });
    expect(count).toHaveBeenCalledWith({ where: expect.objectContaining({
      companyId: "company-1", number: undefined, status: { notIn: ["COMPLETED", "CANCELLED"] },
      salesOrders: { some: { salesOrder: { companyId: "company-1", number: "PED-2026-000123" } } },
    }) });
  });
});
