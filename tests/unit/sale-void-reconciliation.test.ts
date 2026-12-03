import type { PrismaClient } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refreshElectronicDocument, voidElectronicSale } from "@/modules/electronic-billing/application/electronic-document-service";
import { ElectronicBillingClient } from "@/modules/electronic-billing/infrastructure/client";
import { BillingValidationError, ElectronicBillingError } from "@/modules/electronic-billing/application/errors";
import { addSalePayment } from "@/modules/sales/application/sale-service";

vi.mock("@/modules/electronic-billing/infrastructure/config", () => ({ readElectronicBillingConfig: () => ({}) }));
afterEach(() => vi.restoreAllMocks());

function fixture(kind: "INVOICE" | "RECEIPT") {
  const company = { taxId: "empresa" };
  const sale = { id: "venta", companyId: "empresa", status: "ISSUED", payments: [], company,
    electronicDocuments: [{ kind, status: "ACCEPTED", remoteId: "15", series: "TEST", correlativo: "1" }] };
  const initial = { id: "solicitud", saleId: sale.id, companyId: sale.companyId, businessKey: "sale:venta:void", status: "SUBMITTING",
    remoteId: null as string | null, attempts: 0, kind: kind === "INVOICE" ? "VOIDED_DOCUMENT" : "DAILY_SUMMARY", updatedAt: new Date(), company };
  let document = initial;
  const tx = {
    $queryRaw: vi.fn(),
    electronicDocument: {
      upsert: async () => document, findFirst: async () => document, findUnique: async () => document,
      findUniqueOrThrow: async () => document,
      updateMany: async ({ data }: { data: { status: string } }) => {
        document = { ...document, status: data.status };
        return { count: 1 };
      },
      update: async ({ data }: { data: Partial<typeof initial> }) => (document = { ...document, ...data, updatedAt: new Date() }),
    },
    sale: {
      findFirst: async () => sale,
      updateMany: async ({ where, data }: { where: { status: string }; data: { status: string } }) => {
        if (where.status !== sale.status) return { count: 0 };
        sale.status = data.status;
        return { count: 1 };
      },
    },
    auditLog: { create: vi.fn() }, outboxEvent: { create: vi.fn() },
  };
  const database = { ...tx, $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaClient;
  return { database, sale, command: { saleId: sale.id, companyId: sale.companyId, userId: "usuario" } };
}

describe("anulación electrónica desde Ventas", () => {
  it.each(["INVOICE", "RECEIPT"] as const)("mantiene %s emitida hasta la aceptación y bloquea pagos durante la espera", async (kind) => {
    const { database, command, sale } = fixture(kind);
    const submit = vi.spyOn(ElectronicBillingClient.prototype, kind === "INVOICE" ? "createVoidedDocument" : "createDailySummary")
      .mockResolvedValue({ id: 70, estado: "enviado" });
    const request = await voidElectronicSale(database, command);
    expect(sale.status).toBe("ISSUED");
    await voidElectronicSale(database, command);
    expect(submit).toHaveBeenCalledTimes(1);
    await expect(addSalePayment(database, { ...command, amount: 1, paymentDate: new Date(), method: "CASH" }))
      .rejects.toMatchObject({ code: "SALE_VOID_REQUESTED" });
    vi.spyOn(ElectronicBillingClient.prototype, "getDocumentStatus").mockResolvedValue({ id: 70, estado: "aceptado_con_observacion" });
    await refreshElectronicDocument(database, command.companyId, request.id);
    expect(sale.status).toBe("VOIDED");
  });

  it.each([
    [new BillingValidationError("Solicitud inválida"), "REJECTED"],
    [new ElectronicBillingError("BILLING_NETWORK_ERROR", "Sin respuesta", 502, true), "ERROR"],
  ] as const)("permite reintentar una solicitud sin identificador remoto (%s)", async (error, expected) => {
    const { database, command, sale } = fixture("INVOICE");
    const submit = vi.spyOn(ElectronicBillingClient.prototype, "createVoidedDocument")
      .mockRejectedValueOnce(error).mockResolvedValueOnce({ id: 70, estado: "aceptado" });
    await expect(voidElectronicSale(database, command)).rejects.toBe(error);
    expect(await database.electronicDocument.findFirst()).toMatchObject({ status: expected, remoteId: null });
    expect(sale.status).toBe("ISSUED");
    await voidElectronicSale(database, command);
    expect(sale.status).toBe("VOIDED");
    expect(submit.mock.calls[0]?.[1]).toBe(submit.mock.calls[1]?.[1]);
  });

  it("recupera una venta histórica anulada prematuramente y conserva la explicación del rechazo", async () => {
    const { database, command, sale } = fixture("INVOICE");
    vi.spyOn(ElectronicBillingClient.prototype, "createVoidedDocument").mockResolvedValue({ id: 70, estado: "procesando" });
    const request = await voidElectronicSale(database, command);
    sale.status = "VOIDED";
    vi.spyOn(ElectronicBillingClient.prototype, "getDocumentStatus").mockResolvedValue({ id: 70, sunat: { estado: "rechazado", descripcion: "Dato incorrecto" } });
    expect(await refreshElectronicDocument(database, command.companyId, request.id)).toMatchObject({ status: "REJECTED", sunatDescription: "Dato incorrecto" });
    expect(sale.status).toBe("ISSUED");
  });
});
