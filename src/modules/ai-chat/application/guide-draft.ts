import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { getFiscalAdministration } from "@/modules/electronic-billing/application/electronic-document-service";
import type { AiGuideDraft } from "@/modules/ai-chat/domain/types";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const optionalText = z.preprocess((value) => value === null || value === "" ? undefined : value, z.string().trim().min(1).max(500).optional());
const commonSchema = z.object({
  saleReference: z.string().trim().min(2).max(120),
  series: optionalText,
  transferDate: z.string().regex(isoDate).optional(),
  transferReason: z.enum(["01", "02", "04", "08", "09", "13"]).default("01"),
  totalWeightKg: z.coerce.number().positive().finite(),
  packageCount: z.coerce.number().int().positive().optional(),
  departureUbigeo: optionalText,
  departureAddress: optionalText,
  arrivalUbigeo: optionalText,
  arrivalAddress: optionalText,
});

export const prepareSenderGuideSchema = commonSchema.extend({
  transportMode: z.enum(["PUBLIC", "PRIVATE"]),
  carrierTaxId: optionalText,
  carrierName: optionalText,
  carrierMtc: optionalText,
  vehiclePlate: optionalText,
  driverDocumentType: z.enum(["DNI", "RUC", "FOREIGN_CARD", "PASSPORT"]).optional(),
  driverDocument: optionalText,
  driverNames: optionalText,
  driverSurnames: optionalText,
  driverLicense: optionalText,
}).superRefine((value, context) => {
  const publicFields = [value.carrierTaxId, value.carrierName];
  const privateFields = [value.vehiclePlate, value.driverDocumentType, value.driverDocument, value.driverNames, value.driverSurnames, value.driverLicense];
  if (value.transportMode === "PUBLIC" && publicFields.some((field) => !field)) {
    context.addIssue({ code: "custom", path: ["carrierTaxId"], message: "El transporte público requiere RUC y razón social del transportista." });
  }
  if (value.transportMode === "PRIVATE" && privateFields.some((field) => !field)) {
    context.addIssue({ code: "custom", path: ["vehiclePlate"], message: "El transporte privado requiere placa y todos los datos del conductor." });
  }
});

export const prepareCarrierGuideSchema = commonSchema.extend({
  relatedSenderGuide: z.string().trim().min(3).max(50),
  transportMode: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
  vehiclePlate: z.string().trim().min(2).max(30),
  circulationCertificate: optionalText,
  driverDocumentType: z.enum(["DNI", "RUC", "FOREIGN_CARD", "PASSPORT"]),
  driverDocument: z.string().trim().min(1).max(30),
  driverNames: z.string().trim().min(1).max(500),
  driverSurnames: z.string().trim().min(1).max(500),
  driverLicense: z.string().trim().min(1).max(30),
});

type GuidePreparationResult = {
  kind: "guide_preview";
  guideKind: "SENDER_GUIDE" | "CARRIER_GUIDE";
  ready: boolean;
  issues: string[];
  draft?: AiGuideDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function invalid(guideKind: GuidePreparationResult["guideKind"], issues: string[], candidates?: Record<string, unknown>): GuidePreparationResult {
  return {
    kind: "guide_preview",
    guideKind,
    ready: false,
    issues,
    candidates,
    instruction: `Explica únicamente los datos que impiden preparar la guía ${guideKind === "SENDER_GUIDE" ? "remitente" : "transportista"}. No afirmes que fue emitida ni enviada a SUNAT.`,
  };
}

function normalized(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function documentCode(value: "DNI" | "RUC" | "FOREIGN_CARD" | "PASSPORT") {
  return { DNI: "1", RUC: "6", FOREIGN_CARD: "4", PASSPORT: "7" }[value];
}

const reasonLabels: Record<string, string> = {
  "01": "Venta",
  "02": "Compra",
  "04": "Traslado entre establecimientos",
  "08": "Importación",
  "09": "Exportación",
  "13": "Otros",
};

export async function prepareGuideDraft(
  database: PrismaClient,
  companyId: string,
  guideKind: "SENDER_GUIDE" | "CARRIER_GUIDE",
  rawInput: unknown,
  readAdministration: typeof getFiscalAdministration = getFiscalAdministration,
): Promise<GuidePreparationResult> {
  const input = guideKind === "SENDER_GUIDE" ? prepareSenderGuideSchema.parse(rawInput) : prepareCarrierGuideSchema.parse(rawInput);
  const sales = await database.sale.findMany({
    where: {
      companyId,
      status: { not: "VOIDED" },
      OR: [
        { number: { contains: input.saleReference, mode: "insensitive" } },
        { customer: { name: { contains: input.saleReference, mode: "insensitive" } } },
        { salesOrders: { some: { salesOrder: { number: { contains: input.saleReference, mode: "insensitive" } } } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: {
      id: true,
      number: true,
      issueDate: true,
      company: { select: { name: true, taxId: true } },
      customer: { select: { code: true, name: true, documentType: true, taxId: true, fiscalAddress: true, ubigeo: true } },
      lines: {
        select: {
          quantity: true,
          productVariant: { select: { sku: true, product: { select: { name: true } }, size: { select: { code: true, name: true } } } },
        },
      },
    },
  });
  const exact = sales.filter((sale) => normalized(sale.number) === normalized(input.saleReference));
  const sale = exact.length === 1 ? exact[0] : sales.length === 1 ? sales[0] : undefined;
  if (!sale) {
    return invalid(guideKind, [sales.length ? "La referencia coincide con varias ventas. Indica el código completo de la venta." : "No encontré una venta que coincida con la referencia."], sales.length ? { sales: sales.map((item) => ({ number: item.number, customer: item.customer.name })) } : undefined);
  }
  if (!sale.lines.length || sale.lines.some((line) => !new Decimal(line.quantity.toString()).greaterThan(0))) {
    return invalid(guideKind, ["La venta debe contener productos con cantidades mayores que cero."]);
  }
  if (!sale.customer.taxId) return invalid(guideKind, ["El cliente necesita un documento de identidad registrado."]);
  if (!sale.customer.fiscalAddress && !input.arrivalAddress) return invalid(guideKind, ["Indica la dirección de llegada porque el cliente no tiene una dirección fiscal registrada."]);
  if (!sale.customer.ubigeo && !input.arrivalUbigeo) return invalid(guideKind, ["Indica el ubigeo de llegada porque el cliente no lo tiene registrado."]);
  if (guideKind === "CARRIER_GUIDE" && (!sale.company.taxId || !/^\d{11}$/.test(sale.company.taxId))) {
    return invalid(guideKind, ["La empresa necesita un RUC válido de 11 dígitos para figurar como remitente."]);
  }

  let administration: Awaited<ReturnType<typeof getFiscalAdministration>>;
  try {
    administration = await readAdministration(database, companyId);
  } catch (error) {
    return invalid(guideKind, [error instanceof Error ? error.message : "No se pudieron consultar las series y sucursales de facturación."]);
  }
  const documentType = guideKind === "SENDER_GUIDE" ? "09" : "31";
  const available = administration.series.filter((item) => item.activo && item.tipo_documento === documentType);
  const requestedSeries = input.series?.trim().toUpperCase();
  const selectedSeries = requestedSeries
    ? available.find((item) => item.serie.toUpperCase() === requestedSeries)
    : available.length === 1 ? available[0] : undefined;
  if (!selectedSeries) {
    return invalid(guideKind, [requestedSeries ? `La serie ${requestedSeries} no está activa para esta clase de guía.` : available.length ? `Indica qué serie de guía ${guideKind === "SENDER_GUIDE" ? "remitente" : "transportista"} se debe usar.` : `No existe una serie activa para guía ${guideKind === "SENDER_GUIDE" ? "remitente" : "transportista"}.`], available.length ? { series: available.map((item) => ({ series: item.serie, nextNumber: item.siguiente_numero })) } : undefined);
  }
  const primaryBranch = administration.branches.find((branch) => branch.activo && branch.es_principal)
    ?? administration.branches.find((branch) => branch.activo);
  const departureUbigeo = input.departureUbigeo ?? primaryBranch?.ubigeo;
  const departureAddress = input.departureAddress ?? primaryBranch?.direccion;
  if (!departureUbigeo || !/^\d{6}$/.test(departureUbigeo) || !departureAddress) {
    return invalid(guideKind, ["Indica una dirección y un ubigeo de partida válidos; la sucursal principal no tiene ambos datos completos."]);
  }
  const arrivalUbigeo = input.arrivalUbigeo ?? sale.customer.ubigeo!;
  const arrivalAddress = input.arrivalAddress ?? sale.customer.fiscalAddress!;
  if (!/^\d{6}$/.test(arrivalUbigeo)) return invalid(guideKind, ["El ubigeo de llegada debe tener 6 dígitos."]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const modeCode = input.transportMode === "PRIVATE" ? "02" : "01";
  const customerDocumentCode = sale.customer.documentType === "DNI" ? "1" : sale.customer.documentType === "RUC" ? "6" : "0";
  const items = sale.lines.map((line) => ({
    codigo: line.productVariant.sku,
    descripcion: `${line.productVariant.product.name} · Talla ${line.productVariant.size.code || line.productVariant.size.name}`,
    cantidad: Number(line.quantity.toString()),
    unidad: "NIU",
  }));
  const payload: Record<string, unknown> = {
    serie: selectedSeries.serie,
    fecha_emision: today,
    destinatario: { tipo_doc: customerDocumentCode, num_doc: sale.customer.taxId, razon_social: sale.customer.name, direccion: arrivalAddress },
    cod_traslado: input.transferReason,
    mod_traslado: modeCode,
    fecha_traslado: input.transferDate ?? today,
    peso_total: input.totalWeightKg,
    und_peso_total: "KGM",
    ...(input.packageCount ? { num_bultos: input.packageCount } : {}),
    partida_ubigeo: departureUbigeo,
    partida_direccion: departureAddress,
    llegada_ubigeo: arrivalUbigeo,
    llegada_direccion: arrivalAddress,
    items,
  };
  let transportSummary: string;
  let relatedDocument: string | undefined;
  if (guideKind === "SENDER_GUIDE") {
    const sender = input as z.infer<typeof prepareSenderGuideSchema>;
    if (sender.transportMode === "PUBLIC") {
      payload.transportista = { tipo_doc: "6", num_doc: sender.carrierTaxId, razon_social: sender.carrierName, ...(sender.carrierMtc ? { nro_mtc: sender.carrierMtc } : {}) };
      transportSummary = `${sender.carrierName} · RUC ${sender.carrierTaxId}${sender.carrierMtc ? ` · MTC ${sender.carrierMtc}` : ""}`;
    } else {
      payload.vehiculo = { placa: sender.vehiclePlate };
      payload.conductor = { tipo: "Principal", tipo_doc: documentCode(sender.driverDocumentType!), num_doc: sender.driverDocument, nombres: sender.driverNames, apellidos: sender.driverSurnames, licencia: sender.driverLicense };
      transportSummary = `Placa ${sender.vehiclePlate} · ${sender.driverNames} ${sender.driverSurnames} · Licencia ${sender.driverLicense}`;
    }
  } else {
    const carrier = input as z.infer<typeof prepareCarrierGuideSchema>;
    relatedDocument = carrier.relatedSenderGuide.trim().toUpperCase();
    payload.remitente = { tipo_doc: "6", num_doc: sale.company.taxId, razon_social: sale.company.name, direccion: departureAddress };
    payload.doc_relacionado = { tipo_codigo: "09", numero: relatedDocument, ruc_emisor: sale.company.taxId };
    payload.vehiculo = { placa: carrier.vehiclePlate, ...(carrier.circulationCertificate ? { nro_circulacion: carrier.circulationCertificate } : {}) };
    payload.conductor = [{ tipo: "Principal", tipo_doc: documentCode(carrier.driverDocumentType), num_doc: carrier.driverDocument, nombres: carrier.driverNames, apellidos: carrier.driverSurnames, licencia: carrier.driverLicense }];
    transportSummary = `Placa ${carrier.vehiclePlate} · ${carrier.driverNames} ${carrier.driverSurnames} · Licencia ${carrier.driverLicense}`;
  }
  const draft: AiGuideDraft = {
    kind: guideKind,
    sale: { id: sale.id, number: sale.number },
    customer: { code: sale.customer.code, name: sale.customer.name, taxId: sale.customer.taxId },
    series: { code: selectedSeries.serie, nextNumber: selectedSeries.siguiente_numero },
    operationKey: `ai-guide:${randomUUID()}`,
    issueDate: today,
    transferDate: input.transferDate ?? today,
    transferReason: { code: input.transferReason, label: reasonLabels[input.transferReason] },
    transportMode: { code: modeCode, label: modeCode === "01" ? "Público" : "Privado" },
    weight: { amount: new Decimal(input.totalWeightKg).toFixed(3), unit: "KGM" },
    packages: input.packageCount,
    departure: { ubigeo: departureUbigeo, address: departureAddress },
    arrival: { ubigeo: arrivalUbigeo, address: arrivalAddress },
    relatedDocument,
    transportSummary,
    items: items.map((item) => ({ code: item.codigo, description: item.descripcion, quantity: new Decimal(item.cantidad).toString(), unit: item.unidad })),
    payload,
  };
  return {
    kind: "guide_preview",
    guideKind,
    ready: true,
    issues: [],
    draft,
    instruction: `Presenta una vista previa breve de la guía ${guideKind === "SENDER_GUIDE" ? "remitente" : "transportista"}. Advierte que solo será enviada a SUNAT al confirmar expresamente la tarjeta.`,
  };
}

export function isReadyGuidePreparation(value: unknown): value is GuidePreparationResult & { ready: true; draft: AiGuideDraft } {
  return Boolean(value && typeof value === "object" && (value as GuidePreparationResult).kind === "guide_preview" && (value as GuidePreparationResult).ready && (value as GuidePreparationResult).draft);
}
