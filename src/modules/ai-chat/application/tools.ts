import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { paymentSummary, saleTotals } from "@/modules/sales/domain/sale-calculations";
import { searchFunctionalKnowledge } from "@/modules/ai-chat/application/knowledge-search";
import { prepareQuotationDraft } from "@/modules/ai-chat/application/quotation-draft";
import { prepareOrderDraft } from "@/modules/ai-chat/application/order-draft";
import { prepareOrderConfirmation } from "@/modules/ai-chat/application/order-confirmation";
import { prepareQuotationAction, quotationActionForTool } from "@/modules/ai-chat/application/quotation-action";
import { inventoryActionTools, inventoryToolPermissions, prepareInventoryOperation } from "@/modules/ai-chat/application/inventory-actions";
import { prepareProductionDraft } from "@/modules/ai-chat/application/production-draft";
import { findProductionPdf, productionPdfTool } from "@/modules/ai-chat/application/production-pdf";
import { prepareSaleDraft } from "@/modules/ai-chat/application/sale-draft";
import { prepareInvoiceDraft } from "@/modules/ai-chat/application/invoice-draft";
import { prepareGuideDraft } from "@/modules/ai-chat/application/guide-draft";
import { isOperationalTool, operationalSearchTools, searchOperations } from "@/modules/ai-chat/application/operational-search";
import { searchArchivedElectronicDocuments } from "@/modules/electronic-billing/application/electronic-document-service";
import type { AiToolDefinition } from "@/modules/ai-chat/domain/types";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const optionalDate = z.string().regex(isoDate).optional();
const saleStatuses = ["DRAFT", "ISSUED", "VOIDED"] as const;
const paymentStatuses = ["PENDING", "PARTIAL", "PAID"] as const;
const documentKinds = ["INVOICE", "RECEIPT", "CREDIT_NOTE", "DEBIT_NOTE", "SENDER_GUIDE", "CARRIER_GUIDE", "RETENTION", "PERCEPTION", "PURCHASE_SETTLEMENT", "DAILY_SUMMARY", "VOIDED_DOCUMENT", "REVERSION"] as const;
const documentStatuses = ["SUBMITTING", "PENDING", "SENT", "PROCESSING", "ACCEPTED", "ACCEPTED_WITH_OBSERVATION", "REJECTED", "ERROR", "VOIDED"] as const;

const summarySchema = z.object({
  dateFrom: optionalDate,
  dateTo: optionalDate,
  status: z.enum(saleStatuses).optional(),
  paymentStatus: z.enum(paymentStatuses).optional(),
});

const searchSalesSchema = summarySchema.extend({
  query: z.string().trim().max(100).optional(),
  limit: z.number().int().min(1).max(10).default(10),
});

const searchDocumentsSchema = z.object({
  query: z.string().trim().max(100).optional(),
  dateFrom: optionalDate,
  dateTo: optionalDate,
  kind: z.enum(documentKinds).optional(),
  status: z.enum(documentStatuses).optional(),
  limit: z.number().int().min(1).max(25).default(10),
});

const searchKnowledgeSchema = z.object({
  query: z.string().trim().min(3).max(300),
  limit: z.number().int().min(1).max(8).default(5),
});

const searchArchiveSchema = z.object({
  query: z.string().trim().min(3).max(200),
  limit: z.number().int().min(1).max(20).default(8),
});

const commonDateProperties = {
  dateFrom: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha inicial inclusiva, en formato YYYY-MM-DD." },
  dateTo: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha final inclusiva, en formato YYYY-MM-DD." },
};

export const aiToolDefinitions: AiToolDefinition[] = [
  ...operationalSearchTools,
  ...inventoryActionTools,
  productionPdfTool,
  ...[
    { name: "prepare_quotation_approval", description: "Prepara la vista previa de aprobación de una cotización existente vigente, en borrador o enviada. No la aprueba." },
    { name: "prepare_quotation_conversion", description: "Prepara la vista previa para convertir una cotización aprobada en un pedido en borrador. No crea ni confirma el pedido." },
  ].map((tool) => ({
    ...tool,
    inputSchema: {
      type: "object",
      properties: { quotationReference: { type: "string", description: "Código completo o correlativo tal como lo escribió el usuario, por ejemplo COT-2026-000003 o 0003." } },
      required: ["quotationReference"],
      additionalProperties: false,
    },
  })),
  {
    name: "prepare_order_confirmation",
    description: "Prepara la confirmación de un pedido existente en borrador. Úsala si el usuario pide confirmar un pedido. Devuelve solo una vista previa y la acción se ejecuta al pulsar Confirmar pedido en la interfaz.",
    inputSchema: {
      type: "object",
      properties: { orderReference: { type: "string", description: "Código completo o correlativo del pedido, por ejemplo PED-2026-000003 o 0003. Envía la referencia tal como la escribió el usuario." } },
      required: ["orderReference"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_sender_guide",
    description: "Prepara una vista previa de guía de remisión remitente SUNAT (tipo 09) desde una venta. Obtiene destinatario y bienes de la venta, y partida de la sucursal principal. No la confundas con una guía transportista ni la emitas sin confirmación.",
    inputSchema: {
      type: "object",
      properties: {
        saleReference: { type: "string", description: "Código completo de venta; también admite pedido relacionado o cliente si la coincidencia es única." },
        series: { type: "string", description: "Serie activa de guía remitente. Omítela si solo existe una." },
        transferDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha de inicio del traslado. Omítela para hoy en Lima." },
        transferReason: { type: "string", enum: ["01", "02", "04", "08", "09", "13"], default: "01", description: "01 venta, 02 compra, 04 entre establecimientos, 08 importación, 09 exportación, 13 otros." },
        totalWeightKg: { type: "number", exclusiveMinimum: 0, description: "Peso total real en kilogramos. Nunca lo inventes." },
        packageCount: { type: "integer", minimum: 1, description: "Número de bultos, si el usuario lo indica." },
        departureUbigeo: { type: "string", description: "Ubigeo de partida de 6 dígitos. Omítelo para usar la sucursal principal." },
        departureAddress: { type: "string", description: "Dirección de partida. Omítela para usar la sucursal principal." },
        arrivalUbigeo: { type: "string", description: "Ubigeo de llegada de 6 dígitos. Omítelo para usar el del cliente." },
        arrivalAddress: { type: "string", description: "Dirección de llegada. Omítela para usar la fiscal del cliente." },
        transportMode: { type: "string", enum: ["PUBLIC", "PRIVATE"], description: "PUBLIC requiere transportista; PRIVATE requiere vehículo y conductor." },
        carrierTaxId: { type: "string", description: "RUC del transportista para transporte público." },
        carrierName: { type: "string", description: "Razón social del transportista para transporte público." },
        carrierMtc: { type: "string", description: "Número MTC opcional del transportista." },
        vehiclePlate: { type: "string", description: "Placa para transporte privado." },
        driverDocumentType: { type: "string", enum: ["DNI", "RUC", "FOREIGN_CARD", "PASSPORT"] },
        driverDocument: { type: "string" },
        driverNames: { type: "string" },
        driverSurnames: { type: "string" },
        driverLicense: { type: "string" },
      },
      required: ["saleReference", "totalWeightKg", "transportMode"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_carrier_guide",
    description: "Prepara una vista previa de guía de remisión transportista SUNAT (tipo 31) desde una venta y una guía remitente relacionada. Requiere vehículo y conductor. No la confundas ni sincronices como guía remitente, y no la emitas sin confirmación.",
    inputSchema: {
      type: "object",
      properties: {
        saleReference: { type: "string", description: "Código completo de venta; también admite pedido relacionado o cliente si la coincidencia es única." },
        series: { type: "string", description: "Serie activa de guía transportista. Omítela si solo existe una." },
        relatedSenderGuide: { type: "string", description: "Número completo de la guía remitente relacionada, por ejemplo T001-123." },
        transferDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        transferReason: { type: "string", enum: ["01", "02", "04", "08", "09", "13"], default: "01" },
        totalWeightKg: { type: "number", exclusiveMinimum: 0, description: "Peso total real en kilogramos. Nunca lo inventes." },
        packageCount: { type: "integer", minimum: 1 },
        departureUbigeo: { type: "string", description: "Omítelo para usar el de la sucursal principal." },
        departureAddress: { type: "string", description: "Omítela para usar la sucursal principal." },
        arrivalUbigeo: { type: "string", description: "Omítelo para usar el del cliente." },
        arrivalAddress: { type: "string", description: "Omítela para usar la fiscal del cliente." },
        transportMode: { type: "string", enum: ["PUBLIC", "PRIVATE"], default: "PUBLIC" },
        vehiclePlate: { type: "string" },
        circulationCertificate: { type: "string" },
        driverDocumentType: { type: "string", enum: ["DNI", "RUC", "FOREIGN_CARD", "PASSPORT"] },
        driverDocument: { type: "string" },
        driverNames: { type: "string" },
        driverSurnames: { type: "string" },
        driverLicense: { type: "string" },
      },
      required: ["saleReference", "relatedSenderGuide", "totalWeightKg", "vehiclePlate", "driverDocumentType", "driverDocument", "driverNames", "driverSurnames", "driverLicense"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_quotation",
    description: "Prepara una vista previa de cotización a partir de un cliente registrado, una matriz y cantidades por talla. Contrasta cliente, matriz, variantes, moneda y precios. No crea ningún registro: si la propuesta queda lista, la interfaz pedirá confirmación explícita al usuario.",
    inputSchema: {
      type: "object",
      properties: {
        customerName: { type: "string", description: "Nombre o razón social del cliente. 'Clientes varios' es válido solo si existe como cliente activo." },
        matrixCode: { type: "string", description: "Código de matriz completo o referencia abreviada. Por ejemplo, '924' puede resolver A0924RB si es la única matriz activa con esa parte numérica." },
        priceTier: { type: "string", enum: ["WHOLESALE", "SEMI_WHOLESALE", "RETAIL"], description: "Tarifa solicitada expresamente: WHOLESALE=mayorista, SEMI_WHOLESALE=semimayorista, RETAIL=minorista. Omítela para usar el tipo del cliente." },
        currencyCode: { type: "string", description: "Código de moneda de tres letras. Omítelo para usar la moneda base." },
        validDays: { type: "integer", minimum: 1, maximum: 90, default: 15 },
        discountRate: { type: "number", description: "Porcentaje de descuento; por defecto 0." },
        lines: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: {
            type: "object",
            properties: {
              size: { type: "string", description: "Talla con su grupo cuando se conozca, por ejemplo D39, C40, J35 o N22. Puede enviarse solo el número si dentro de la matriz corresponde a una única variante; expande cada rango solicitado en una línea por talla." },
              quantity: { type: "number", exclusiveMinimum: 0, description: "Cantidad solicitada para la talla." },
              sku: { type: "string", description: "SKU exacto, útil cuando existen varias variantes de la misma talla." },
              primaryColor: { type: "string", description: "Color principal para desambiguar variantes." },
              secondaryColor: { type: "string", description: "Color secundario para desambiguar variantes bicolor." },
              unitPrice: { type: "number", exclusiveMinimum: 0, description: "Precio unitario neto opcional. Inclúyelo únicamente si el usuario indicó un importe numérico explícito; una tarifa como semimayorista se expresa con priceTier y este campo se omite." },
            },
            required: ["size", "quantity"],
            additionalProperties: false,
          },
        },
      },
      required: ["customerName", "matrixCode", "lines"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_order",
    description: "Prepara una vista previa de pedido en borrador a partir de un cliente registrado, una matriz y cantidades por talla. Valida cliente, variantes y precios. No confirma el pedido, no reserva stock y no crea producción; la interfaz exige confirmación explícita para registrar el borrador.",
    inputSchema: {
      type: "object",
      properties: {
        customerName: { type: "string", description: "Nombre o razón social del cliente registrado." },
        matrixCode: { type: "string", description: "Código de matriz completo o referencia abreviada; por ejemplo, 924 puede resolver A0924RB si la coincidencia es única." },
        priceTier: { type: "string", enum: ["WHOLESALE", "SEMI_WHOLESALE", "RETAIL"], description: "Tarifa solicitada. Omítela para usar el tipo configurado en el cliente." },
        requestedAt: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha del pedido YYYY-MM-DD. Omítela para usar la fecha actual de Lima." },
        promisedAt: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha prometida opcional YYYY-MM-DD." },
        fulfillment: { type: "string", enum: ["TO_PRODUCE", "FROM_STOCK"], description: "Modo de atención. Usa TO_PRODUCE por defecto; FROM_STOCK solo cuando el usuario lo pida expresamente." },
        lines: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: {
            type: "object",
            properties: {
              size: { type: "string", description: "Talla con grupo cuando se conozca. Puede ser solo el número si la matriz permite resolver una única variante. Expande los rangos en una línea por talla." },
              quantity: { type: "number", exclusiveMinimum: 0, description: "Cantidad solicitada para la talla." },
              sku: { type: "string", description: "SKU exacto opcional para desambiguar." },
              primaryColor: { type: "string", description: "Color principal opcional para desambiguar." },
              secondaryColor: { type: "string", description: "Color secundario opcional para desambiguar." },
              unitPrice: { type: "number", exclusiveMinimum: 0, description: "Precio neto opcional, únicamente si el usuario indicó un importe explícito. Para una tarifa comercial usa priceTier y omite este campo." },
            },
            required: ["size", "quantity"],
            additionalProperties: false,
          },
        },
      },
      required: ["customerName", "matrixCode", "lines"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_production",
    description: "Prepara una vista previa de orden de producción a partir de un pedido confirmado y pendiente de producir. Resuelve el pedido, almacén, matriz, color, tallas, adiciones y marca. No reserva materiales ni inicia producción; la interfaz exige confirmación explícita para crear el borrador.",
    inputSchema: {
      type: "object",
      properties: {
        orderReference: { type: "string", description: "Código completo del pedido (PED-2026-000123), correlativo abreviado (por ejemplo 003) o nombre del cliente si identifica un único pedido. Envía la referencia escrita por el usuario sin adivinar el año; no confundas el pedido con la matriz." },
        matrixCode: { type: "string", description: "Matriz o referencia abreviada para elegir un producto cuando el pedido contiene más de una combinación." },
        color: { type: "string", description: "Color o combinación de colores para desambiguar líneas de la misma matriz." },
        warehouseCode: { type: "string", description: "Código o nombre exacto del almacén. Omítelo para usar PRINCIPAL o el único almacén activo." },
        plannedAt: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha planificada YYYY-MM-DD. Omítela para usar la fecha actual de Lima." },
        priority: { type: "integer", minimum: 1, maximum: 3, default: 2, description: "Prioridad: 1 alta, 2 normal, 3 baja." },
      },
      required: ["orderReference"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_sale",
    description: "Prepara una vista previa de venta a partir de uno o varios pedidos despachados del mismo cliente. Usa las cantidades realmente empacadas, conserva los precios de los pedidos y valida que no exista otra venta. No emite ni envía documentos a SUNAT; la interfaz exige confirmación para crear el borrador.",
    inputSchema: {
      type: "object",
      properties: {
        orderReferences: { type: "array", minItems: 1, maxItems: 20, items: { type: "string" }, description: "Códigos completos de pedidos despachados. Un nombre de cliente solo es válido si identifica un único pedido disponible." },
        documentType: { type: "string", enum: ["INVOICE", "RECEIPT", "SALE_NOTE", "OTHER"], default: "SALE_NOTE", description: "INVOICE=factura, RECEIPT=boleta, SALE_NOTE=nota de venta. Usa SALE_NOTE si el usuario no indica un tipo." },
        currencyCode: { type: "string", description: "Código de moneda de tres letras. Omítelo para usar la moneda base de la empresa." },
        issueDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha de emisión YYYY-MM-DD. Omítela para usar la fecha actual de Lima." },
        dueDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Fecha de vencimiento opcional YYYY-MM-DD." },
        discountRate: { type: "number", minimum: 0, maximum: 100, default: 0 },
        paymentMethod: { type: "string", enum: ["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"], default: "CREDIT", description: "Forma de pago. Usa CREDIT por defecto." },
      },
      required: ["orderReferences"],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_invoice",
    description: "Prepara la vista previa para emitir a SUNAT una factura desde una venta en borrador. Valida RUC, importes, crédito, serie activa y datos del comprobante. No emite nada por sí sola; la interfaz muestra una confirmación explícita antes del envío.",
    inputSchema: {
      type: "object",
      properties: {
        saleReference: { type: "string", description: "Código de venta, código de pedido relacionado o nombre del cliente. Usa el código completo de venta cuando haya varias coincidencias." },
        series: { type: "string", description: "Serie de factura activa, por ejemplo F001. Omítela si la venta ya tiene una serie activa o solo existe una opción." },
      },
      required: ["saleReference"],
      additionalProperties: false,
    },
  },
  {
    name: "search_knowledge",
    description: "Busca en la documentación funcional vigente de LKINNOVA. Úsala para preguntas sobre procedimientos, permisos, reglas de negocio, estados, importaciones y uso de módulos. No la uses para obtener datos transaccionales actuales.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Pregunta o conceptos funcionales que se deben buscar." },
        limit: { type: "integer", minimum: 1, maximum: 8, default: 5 },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "search_document_archive",
    description: "Busca texto y metadatos en los archivos privados que el usuario guardó en el servidor, como XML, CDR, PDF y adjuntos de comprobantes. Los PDF o imágenes sin OCR pueden aparecer solo por título y metadatos.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Número, cliente, orden de compra o texto que debe aparecer en el archivo." },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 8 },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "get_sales_summary",
    description: "Obtiene cantidad de ventas, importes, cobros y saldos por moneda para un periodo. Úsala para totales y resúmenes.",
    inputSchema: {
      type: "object",
      properties: {
        ...commonDateProperties,
        status: { type: "string", enum: saleStatuses },
        paymentStatus: { type: "string", enum: paymentStatuses },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_sales",
    description: "Busca ventas por código, número de comprobante o cliente y devuelve sus líneas, pagos y estado fiscal.",
    inputSchema: {
      type: "object",
      properties: {
        ...commonDateProperties,
        query: { type: "string", description: "Código de venta, comprobante, RUC o nombre del cliente." },
        status: { type: "string", enum: saleStatuses },
        paymentStatus: { type: "string", enum: paymentStatuses },
        limit: { type: "integer", minimum: 1, maximum: 10, default: 10 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_electronic_documents",
    description: "Busca facturas, boletas, notas, guías remitente o transportista y otros documentos electrónicos con su estado local/SUNAT.",
    inputSchema: {
      type: "object",
      properties: {
        ...commonDateProperties,
        query: { type: "string", description: "Número, serie, correlativo, código de venta o cliente." },
        kind: { type: "string", enum: documentKinds },
        status: { type: "string", enum: documentStatuses },
        limit: { type: "integer", minimum: 1, maximum: 25, default: 10 },
      },
      additionalProperties: false,
    },
  },
];

function dateRange(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  return {
    ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
    ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
  };
}

function dateText(value: Date | null | undefined) {
  return value?.toISOString().slice(0, 10) ?? null;
}

function saleFinancials(sale: {
  lines: { quantity: Decimal.Value; unitPrice: Decimal.Value }[];
  discountRate: Decimal.Value;
  taxRate: Decimal.Value;
  exchangeRate: Decimal.Value;
  payments: { amount: Decimal.Value }[];
}) {
  const totals = saleTotals(sale.lines, sale.discountRate, sale.taxRate, sale.exchangeRate);
  const payments = paymentSummary(totals.total, sale.payments);
  return {
    subtotal: totals.subtotal.toFixed(2),
    tax: totals.tax.toFixed(2),
    total: totals.total.toFixed(2),
    totalPen: totals.totalPen.toFixed(2),
    paid: payments.paid.toFixed(2),
    balance: payments.balance.toFixed(2),
  };
}

export async function executeAiTool(database: PrismaClient, companyId: string, name: string, input: unknown, userMessage = "") {
  if (inventoryToolPermissions(name).length) return prepareInventoryOperation(database, companyId, name, input);
  const quotationAction = quotationActionForTool(name);
  if (quotationAction) return prepareQuotationAction(database, companyId, quotationAction, input);
  if (isOperationalTool(name)) return searchOperations(database, companyId, name, input);
  if (name === "prepare_quotation") return prepareQuotationDraft(database, companyId, input, userMessage);
  if (name === "prepare_order") return prepareOrderDraft(database, companyId, input, userMessage);
  if (name === "prepare_order_confirmation") return prepareOrderConfirmation(database, companyId, input);
  if (name === "prepare_production") return prepareProductionDraft(database, companyId, input);
  if (name === productionPdfTool.name) return findProductionPdf(database, companyId, input);
  if (name === "prepare_sale") return prepareSaleDraft(database, companyId, input);
  if (name === "prepare_invoice") return prepareInvoiceDraft(database, companyId, input);
  if (name === "prepare_sender_guide") return prepareGuideDraft(database, companyId, "SENDER_GUIDE", input);
  if (name === "prepare_carrier_guide") return prepareGuideDraft(database, companyId, "CARRIER_GUIDE", input);

  if (name === "search_knowledge") {
    const parsed = searchKnowledgeSchema.parse(input);
    const results = searchFunctionalKnowledge(parsed.query, parsed.limit);
    return {
      query: parsed.query,
      count: results.length,
      results: results.map(({ source, title, heading, content }) => ({
        source,
        title,
        section: heading,
        content,
        citation: `${source} — ${heading}`,
      })),
      note: results.length ? "Cita las fuentes y secciones utilizadas en la respuesta." : "No se encontraron fragmentos suficientemente relacionados.",
    };
  }

  if (name === "search_document_archive") {
    const parsed = searchArchiveSchema.parse(input);
    try {
      const results = await searchArchivedElectronicDocuments(database, companyId, parsed.query, parsed.limit);
      return {
        query: parsed.query,
        count: results.length,
        results: results.map((document) => ({
          id: document.id,
          title: document.title,
          fileName: document.file_name,
          artifactType: document.artifact_type,
          mimeType: document.mime_type,
          indexStatus: document.index_status,
          excerpt: document.excerpt ?? null,
          metadata: document.metadata ?? null,
          citation: `${document.title} (${document.file_name})`,
        })),
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "No se pudo consultar el repositorio documental." };
    }
  }

  if (name === "get_sales_summary") {
    const parsed = summarySchema.parse(input);
    const sales = await database.sale.findMany({
      where: {
        companyId,
        issueDate: dateRange(parsed.dateFrom, parsed.dateTo),
        status: parsed.status,
        paymentStatus: parsed.paymentStatus,
      },
      select: {
        status: true,
        paymentStatus: true,
        discountRate: true,
        taxRate: true,
        exchangeRate: true,
        currency: { select: { code: true, symbol: true } },
        lines: { select: { quantity: true, unitPrice: true } },
        payments: { select: { amount: true } },
      },
    });
    const byCurrency = new Map<string, { symbol: string; sales: number; total: Decimal; paid: Decimal; balance: Decimal }>();
    for (const sale of sales) {
      const financials = saleFinancials(sale);
      const current = byCurrency.get(sale.currency.code) ?? { symbol: sale.currency.symbol, sales: 0, total: new Decimal(0), paid: new Decimal(0), balance: new Decimal(0) };
      current.sales += 1;
      current.total = current.total.add(financials.total);
      current.paid = current.paid.add(financials.paid);
      current.balance = current.balance.add(financials.balance);
      byCurrency.set(sale.currency.code, current);
    }
    return {
      filters: parsed,
      salesCount: sales.length,
      statusCounts: Object.fromEntries(saleStatuses.map((status) => [status, sales.filter((sale) => sale.status === status).length])),
      paymentStatusCounts: Object.fromEntries(paymentStatuses.map((status) => [status, sales.filter((sale) => sale.paymentStatus === status).length])),
      currencies: [...byCurrency.entries()].map(([currency, value]) => ({ currency, symbol: value.symbol, sales: value.sales, total: value.total.toFixed(2), paid: value.paid.toFixed(2), balance: value.balance.toFixed(2) })),
    };
  }

  if (name === "search_sales") {
    const parsed = searchSalesSchema.parse(input);
    const query = parsed.query;
    const sales = await database.sale.findMany({
      where: {
        companyId,
        issueDate: dateRange(parsed.dateFrom, parsed.dateTo),
        status: parsed.status,
        paymentStatus: parsed.paymentStatus,
        ...(query ? { OR: [
          { number: { contains: query, mode: "insensitive" } },
          { documentSeries: { contains: query, mode: "insensitive" } },
          { documentNumber: { contains: query, mode: "insensitive" } },
          { customer: { name: { contains: query, mode: "insensitive" } } },
          { customer: { code: { contains: query, mode: "insensitive" } } },
          { customer: { taxId: { contains: query, mode: "insensitive" } } },
        ] } : {}),
      },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      take: parsed.limit,
      include: {
        customer: { select: { code: true, name: true, taxId: true } },
        currency: { select: { code: true, symbol: true } },
        lines: { include: { productVariant: { include: { product: { select: { code: true, name: true } }, size: { select: { name: true } }, color: { select: { name: true } } } } } },
        payments: { select: { amount: true, paymentDate: true, method: true, reference: true } },
        electronicDocuments: { select: { kind: true, status: true, number: true, remoteStatus: true, sunatDescription: true, lastCheckedAt: true }, orderBy: { createdAt: "desc" } },
      },
    });
    return {
      filters: parsed,
      count: sales.length,
      items: sales.map((sale) => ({
        id: sale.id,
        code: sale.number,
        documentType: sale.documentType,
        documentNumber: [sale.documentSeries, sale.documentNumber].filter(Boolean).join("-") || null,
        status: sale.status,
        paymentStatus: sale.paymentStatus,
        issueDate: dateText(sale.issueDate),
        dueDate: dateText(sale.dueDate),
        customer: sale.customer,
        currency: sale.currency,
        financials: saleFinancials(sale),
        lines: sale.lines.slice(0, 50).map((line) => ({ sku: line.productVariant.sku, productCode: line.productVariant.product.code, product: line.productVariant.product.name, size: line.productVariant.size.name, color: line.productVariant.color.name, quantity: line.quantity.toString(), unitPrice: line.unitPrice.toString() })),
        linesTruncated: sale.lines.length > 50,
        payments: sale.payments.map((payment) => ({ ...payment, amount: payment.amount.toString(), paymentDate: dateText(payment.paymentDate) })),
        electronicDocuments: sale.electronicDocuments.map((document) => ({ ...document, lastCheckedAt: document.lastCheckedAt?.toISOString() ?? null })),
      })),
    };
  }

  if (name === "search_electronic_documents") {
    const parsed = searchDocumentsSchema.parse(input);
    const query = parsed.query;
    const documents = await database.electronicDocument.findMany({
      where: {
        companyId,
        createdAt: dateRange(parsed.dateFrom, parsed.dateTo),
        kind: parsed.kind,
        status: parsed.status,
        ...(query ? { OR: [
          { number: { contains: query, mode: "insensitive" } },
          { series: { contains: query, mode: "insensitive" } },
          { correlativo: { contains: query, mode: "insensitive" } },
          { businessKey: { contains: query, mode: "insensitive" } },
          { sale: { number: { contains: query, mode: "insensitive" } } },
          { sale: { customer: { name: { contains: query, mode: "insensitive" } } } },
        ] } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: parsed.limit,
      select: {
        id: true, kind: true, status: true, number: true, series: true, correlativo: true,
        remoteStatus: true, sunatCode: true, sunatDescription: true, lastError: true,
        submittedAt: true, acceptedAt: true, lastCheckedAt: true, createdAt: true,
        sale: { select: { number: true, issueDate: true, customer: { select: { code: true, name: true, taxId: true } } } },
      },
    });
    return {
      filters: parsed,
      count: documents.length,
      items: documents.map((document) => ({
        ...document,
        createdAt: document.createdAt.toISOString(),
        submittedAt: document.submittedAt?.toISOString() ?? null,
        acceptedAt: document.acceptedAt?.toISOString() ?? null,
        lastCheckedAt: document.lastCheckedAt?.toISOString() ?? null,
        sale: document.sale ? { ...document.sale, issueDate: dateText(document.sale.issueDate) } : null,
      })),
    };
  }

  throw new Error(`Herramienta no permitida: ${name}`);
}
