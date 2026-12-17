import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { prepareGuideDraft } from "@/modules/ai-chat/application/guide-draft";

function database() {
  return {
    sale: { findMany: async () => [{
      id: "sale-1",
      number: "VTA-2026-000123",
      issueDate: new Date("2026-12-17T00:00:00.000Z"),
      company: { name: "LK INNOVACION", taxId: "20613343769" },
      customer: {
        code: "CLI-000073",
        name: "CALZADOS JAGUAR SAC",
        documentType: "RUC",
        taxId: "20123456789",
        fiscalAddress: "Av. Cliente 123",
        ubigeo: "150101",
      },
      lines: [{
        quantity: new Decimal(30),
        productVariant: { sku: "A0924RB-NEG-J34", product: { name: "924" }, size: { code: "J34", name: "34" } },
      }],
    }] },
  } as unknown as PrismaClient;
}

const readAdministration = async () => ({
  series: [
    { id: 9, tipo: "Guía remitente", tipo_documento: "09", serie: "T001", correlativo: 7, siguiente_numero: "T001-8", sucursal: null, activo: true },
    { id: 31, tipo: "Guía transportista", tipo_documento: "31", serie: "V001", correlativo: 4, siguiente_numero: "V001-5", sucursal: null, activo: true },
  ],
  branches: [{ id: 1, nombre: "Principal", cod_local: "0000", direccion: "Av. Fábrica 456", ubigeo: "150122", telefono: null, email: null, es_principal: true, activo: true, total_series: 2 }],
});

describe("prepareGuideDraft", () => {
  it("prepara una guía remitente tipo 09 sin mezclar la serie transportista", async () => {
    const result = await prepareGuideDraft(database(), "company-1", "SENDER_GUIDE", {
      saleReference: "VTA-2026-000123",
      transferDate: "2026-12-18",
      totalWeightKg: 24.5,
      transportMode: "PRIVATE",
      vehiclePlate: "ABC-123",
      driverDocumentType: "DNI",
      driverDocument: "12345678",
      driverNames: "Juan",
      driverSurnames: "Pérez",
      driverLicense: "Q12345678",
    }, readAdministration);

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({
      kind: "SENDER_GUIDE",
      sale: { number: "VTA-2026-000123" },
      series: { code: "T001", nextNumber: "T001-8" },
      transportMode: { code: "02", label: "Privado" },
      departure: { ubigeo: "150122" },
      arrival: { ubigeo: "150101" },
      items: [{ code: "A0924RB-NEG-J34", quantity: "30" }],
    });
    expect(result.draft?.payload).toMatchObject({ serie: "T001", mod_traslado: "02", vehiculo: { placa: "ABC-123" } });
    expect(result.draft?.payload).not.toHaveProperty("remitente");
  });

  it("prepara una guía transportista tipo 31 relacionada con la guía remitente", async () => {
    const result = await prepareGuideDraft(database(), "company-1", "CARRIER_GUIDE", {
      saleReference: "VTA-2026-000123",
      relatedSenderGuide: "T001-8",
      totalWeightKg: 24.5,
      vehiclePlate: "ABC-123",
      driverDocumentType: "DNI",
      driverDocument: "12345678",
      driverNames: "Juan",
      driverSurnames: "Pérez",
      driverLicense: "Q12345678",
    }, readAdministration);

    expect(result.ready).toBe(true);
    expect(result.draft).toMatchObject({ kind: "CARRIER_GUIDE", series: { code: "V001" }, relatedDocument: "T001-8" });
    expect(result.draft?.payload).toMatchObject({
      serie: "V001",
      doc_relacionado: { tipo_codigo: "09", numero: "T001-8" },
      remitente: { num_doc: "20613343769" },
      conductor: [{ num_doc: "12345678" }],
    });
  });
});
