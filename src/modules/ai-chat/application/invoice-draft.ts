import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { getRemoteBillingSeries } from "@/modules/electronic-billing/application/electronic-document-service";
import { productVariantColorLabel } from "@/modules/products/domain/product-sku";
import { issueSale, SaleError, updateSale } from "@/modules/sales/application/sale-service";
import { saleTotals } from "@/modules/sales/domain/sale-calculations";
import type { AiInvoiceDraft } from "@/modules/ai-chat/domain/types";

export const prepareInvoiceSchema = z.object({
  saleReference: z.string().trim().min(2).max(120),
  series: z.preprocess(
    (value) => value === null || value === "" ? undefined : value,
    z.string().trim().min(1).max(20).optional(),
  ),
});

type InvoicePreparationResult = {
  kind: "invoice_preview";
  ready: boolean;
  issues: string[];
  draft?: AiInvoiceDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function invalid(issues: string[], candidates?: Record<string, unknown>): InvoicePreparationResult {
  return {
    kind: "invoice_preview",
    ready: false,
    issues,
    candidates,
    instruction: "Explica únicamente los datos que impiden facturar. No afirmes que la factura fue emitida ni enviada a SUNAT.",
  };
}

function key(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function prepareInvoiceDraft(
  database: PrismaClient,
  companyId: string,
  rawInput: unknown,
  readSeries: typeof getRemoteBillingSeries = getRemoteBillingSeries,
): Promise<InvoicePreparationResult> {
  const input = prepareInvoiceSchema.parse(rawInput);
  const sales = await database.sale.findMany({
    where: {
      companyId,
      status: "DRAFT",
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
      documentType: true,
      documentSeries: true,
      issueDate: true,
      dueDate: true,
      discountRate: true,
      taxRate: true,
      exchangeRate: true,
      paymentMethod: true,
      customer: { select: { id: true, code: true, name: true, documentType: true, taxId: true, fiscalAddress: true } },
      company: { select: { taxId: true } },
      currency: { select: { code: true, symbol: true } },
      salesOrders: { select: { salesOrder: { select: { number: true } } } },
      electronicDocuments: { where: { kind: "INVOICE" }, select: { remoteId: true, status: true } },
      lines: {
        select: {
          quantity: true,
          unitPrice: true,
          productVariant: {
            select: {
              sku: true,
              product: { select: { name: true } },
              size: { select: { code: true, name: true } },
              color: { select: { name: true } },
              secondaryColor: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  const exact = sales.filter((sale) => key(sale.number) === key(input.saleReference));
  const sale = exact.length === 1 ? exact[0] : sales.length === 1 ? sales[0] : undefined;
  if (!sale) {
    return invalid(
      [sales.length ? "La referencia coincide con varias ventas en borrador. Indica el código completo de la venta." : "No encontré una venta en borrador que coincida con la referencia."],
      sales.length ? { sales: sales.map((item) => ({ number: item.number, customer: item.customer.name })) } : undefined,
    );
  }
  if (sale.electronicDocuments.some((document) => document.remoteId)) {
    return invalid(["La venta ya tiene una factura registrada en la plataforma de facturación."]);
  }
  if (sale.customer.documentType !== "RUC" || !/^\d{11}$/.test(sale.customer.taxId ?? "")) {
    return invalid(["Una factura requiere que el cliente tenga un RUC válido de 11 dígitos."]);
  }
  if (sale.paymentMethod === "CREDIT" && !sale.dueDate) {
    return invalid(["La venta es a crédito y necesita una fecha de vencimiento antes de emitir la factura."]);
  }
  if (!sale.lines.length || sale.lines.some((line) => !new Decimal(line.quantity).greaterThan(0) || !new Decimal(line.unitPrice).greaterThan(0))) {
    return invalid(["La venta debe tener cantidades y precios mayores que cero antes de facturar."]);
  }
  const totals = saleTotals(sale.lines, sale.discountRate, sale.taxRate, sale.exchangeRate);
  if (!totals.total.greaterThan(0)) return invalid(["El total de la venta debe ser mayor que cero antes de facturar."]);

  let remoteSeries: Awaited<ReturnType<typeof getRemoteBillingSeries>>;
  try {
    remoteSeries = await readSeries(sale.company.taxId);
  } catch (error) {
    return invalid([error instanceof Error ? error.message : "No se pudieron consultar las series de facturación."]);
  }
  const available = remoteSeries.filter((item) => item.activo && item.tipo_documento === "01");
  const requested = input.series?.trim().toUpperCase();
  const current = sale.documentSeries?.trim().toUpperCase();
  const selected = requested
    ? available.find((item) => item.serie.toUpperCase() === requested)
    : current
      ? available.find((item) => item.serie.toUpperCase() === current)
      : available.length === 1 ? available[0] : undefined;
  if (!selected) {
    return invalid(
      [requested ? `La serie ${requested} no está activa para facturas.` : available.length ? "Indica la serie de factura que se debe utilizar." : "No existe una serie activa para facturas en la plataforma SUNAT."],
      available.length ? { series: available.map((item) => ({ series: item.serie, nextNumber: item.siguiente_numero, branch: item.sucursal?.nombre ?? null })) } : undefined,
    );
  }

  const draft: AiInvoiceDraft = {
    sale: { id: sale.id, number: sale.number },
    customer: {
      id: sale.customer.id,
      code: sale.customer.code,
      name: sale.customer.name,
      taxId: sale.customer.taxId!,
      fiscalAddress: sale.customer.fiscalAddress ?? undefined,
    },
    salesOrders: sale.salesOrders.map((link) => link.salesOrder.number),
    series: { code: selected.serie, nextNumber: selected.siguiente_numero },
    issueDate: sale.issueDate.toISOString().slice(0, 10),
    dueDate: sale.dueDate?.toISOString().slice(0, 10),
    paymentMethod: sale.paymentMethod,
    currency: { code: sale.currency.code, symbol: sale.currency.symbol },
    lines: sale.lines.map((line) => ({
      sku: line.productVariant.sku,
      product: line.productVariant.product.name,
      size: line.productVariant.size.code || line.productVariant.size.name,
      colors: productVariantColorLabel(line.productVariant.color.name, line.productVariant.secondaryColor?.name),
      quantity: line.quantity.toString(),
      unitPrice: line.unitPrice.toFixed(5),
    })),
    totals: { subtotal: totals.subtotal.toFixed(2), tax: totals.tax.toFixed(2), total: totals.total.toFixed(2) },
  };
  return {
    kind: "invoice_preview",
    ready: true,
    issues: [],
    draft,
    instruction: "Presenta una vista previa breve y advierte que el botón de confirmación emitirá la factura y la enviará a SUNAT; todavía no se realizó ninguna acción.",
  };
}

export async function prepareAndIssueInvoice(database: PrismaClient, command: {
  companyId: string;
  userId: string;
  saleId: string;
  series: string;
}) {
  const sale = await database.sale.findFirst({
    where: { id: command.saleId, companyId: command.companyId },
    select: {
      id: true,
      status: true,
      currencyId: true,
      issueDate: true,
      dueDate: true,
      exchangeRate: true,
      discountRate: true,
      paymentMethod: true,
      notes: true,
      salesOrders: { select: { salesOrderId: true } },
      lines: { select: { productVariantId: true, unitPrice: true } },
    },
  });
  if (!sale) throw new SaleError("SALE_NOT_FOUND", "La venta no existe.");
  if (sale.status !== "DRAFT") throw new SaleError("SALE_INVALID_STATE", "Solo puede facturarse una venta en borrador.");
  await updateSale(database, {
    companyId: command.companyId,
    userId: command.userId,
    saleId: sale.id,
    salesOrderIds: sale.salesOrders.map((link) => link.salesOrderId),
    currencyId: sale.currencyId,
    documentType: "INVOICE",
    documentSeries: command.series.trim().toUpperCase(),
    issueDate: sale.issueDate,
    dueDate: sale.dueDate ?? undefined,
    exchangeRate: sale.exchangeRate,
    discountRate: sale.discountRate,
    paymentMethod: sale.paymentMethod,
    notes: sale.notes ?? undefined,
    lines: sale.lines,
  });
  return issueSale(database, { companyId: command.companyId, userId: command.userId, saleId: sale.id });
}

export function isReadyInvoicePreparation(value: unknown): value is InvoicePreparationResult & { ready: true; draft: AiInvoiceDraft } {
  return Boolean(value && typeof value === "object" && (value as InvoicePreparationResult).kind === "invoice_preview" && (value as InvoicePreparationResult).ready && (value as InvoicePreparationResult).draft);
}
