import Decimal from "decimal.js";
import { PDFDocument, StandardFonts, type PDFPage } from "pdf-lib";
import { formatMoney, formatPercentage, formatQuantity, formatRate, formatUnitPrice } from "@/lib/format/number";
import { balancedTwoLines, drawFooter, drawPageBackground, drawRule, drawText, wrapText } from "@/lib/pdf/primitives";
import { A4, hairline, ink, muted, ochre, ochreSoft, petrol, white } from "@/lib/pdf/theme";
import { sanitizeWinAnsi } from "@/lib/pdf/winansi";
import { paymentSummary, saleTotals } from "@/modules/sales/domain/sale-calculations";

const margin = 40;
const contentBottom = 52;

export type SalePdfData = {
  number: string; status: string; paymentStatus: string; documentType: string; documentSeries: string | null; documentNumber: string | null;
  issueDate: Date; dueDate: Date | null; exchangeRate: unknown; discountRate: unknown; taxRate: unknown; paymentMethod: string; notes: string | null;
  company: { name: string; taxId: string | null };
  customer: { code: string; name: string; taxId: string | null; fiscalAddress: string | null };
  currency: { code: string; symbol: string; isBase: boolean };
  salesOrders: { salesOrder: { number: string } }[];
  lines: { quantity: unknown; unitPrice: unknown; productVariant: { sku: string; product: { name: string }; size: { name: string }; color: { name: string }; secondaryColor: { name: string } | null } }[];
  payments: { amount: unknown; paymentDate: Date; method: string; reference: string | null }[];
};

const date = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const documentLabels: Record<string, string> = { INVOICE: "Factura", RECEIPT: "Boleta", SALE_NOTE: "Nota de venta", OTHER: "Otro" };
const paymentLabels: Record<string, string> = { CASH: "Efectivo", TRANSFER: "Transferencia", CARD: "Tarjeta", CREDIT: "Crédito", OTHER: "Otro" };
const saleStatusLabels: Record<string, string> = { DRAFT: "Borrador", ISSUED: "Emitida", VOIDED: "Anulada", VOID_PENDING: "Anulación en trámite" };
const paymentStatusLabels: Record<string, string> = { PENDING: "Pendiente", PARTIAL: "Parcial", PAID: "Pagada" };

export async function buildSalePdf(record: SalePdfData) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  const width = A4[0] - margin * 2;
  const right = margin + width;
  const pages: PDFPage[] = [];
  let page!: PDFPage;

  const createPage = () => {
    page = document.addPage(A4);
    drawPageBackground(page, A4);
    pages.push(page);
  };

  let top = 0;

  const documentName = `${documentLabels[record.documentType] ?? record.documentType}${record.documentSeries && record.documentNumber ? ` ${record.documentSeries}-${record.documentNumber}` : ""}`;
  const statusLabel = saleStatusLabels[record.status] ?? record.status;
  const paymentStatusLabel = paymentStatusLabels[record.paymentStatus] ?? record.paymentStatus;

  const drawFirstHeader = () => {
    const headerTop = A4[1] - 26;
    const brandWidth = right - margin - 175;
    const companyLines = balancedTwoLines(bold, record.company.name, 12.5, brandWidth);
    const nameStart = headerTop - 16;
    companyLines.forEach((line, index) => drawText(page, bold, line, { x: margin, y: nameStart - index * 14, size: 12.5, color: petrol }));
    if (record.company.taxId) drawText(page, font, `RUC ${record.company.taxId}`, { x: margin, y: nameStart - companyLines.length * 14 + 1, size: 8.5, color: muted, maxWidth: brandWidth });

    drawText(page, bold, "VENTA", { x: right, y: headerTop - 17, size: 19, color: petrol, align: "right" });
    drawText(page, bold, record.number, { x: right, y: headerTop - 31, size: 9.5, color: ink, align: "right" });

    const status = sanitizeWinAnsi(statusLabel);
    const statusSize = 8;
    const badgeWidth = bold.widthOfTextAtSize(status, statusSize) + 16;
    const badgeHeight = 16;
    const badgeX = right - badgeWidth;
    const badgeY = headerTop - 53;
    page.drawRectangle({ x: badgeX, y: badgeY, width: badgeWidth, height: badgeHeight, color: ochreSoft, borderColor: ochre, borderWidth: 0.7 });
    page.drawText(status, { x: badgeX + 8, y: badgeY + (badgeHeight - statusSize) / 2 + 1.5, size: statusSize, font: bold, color: petrol });

    drawRule(page, headerTop - 64, margin, right, hairline, 0.8);
    top = headerTop - 76;
  };

  const drawContinuationHeader = () => {
    const headerTop = A4[1] - 22;
    drawText(page, bold, record.company.name, { x: margin, y: headerTop - 13, size: 8.5, color: petrol, maxWidth: width - 190 });
    drawText(page, bold, `Venta ${record.number}`, { x: right, y: headerTop - 13, size: 8.5, color: petrol, align: "right" });
    drawRule(page, headerTop - 24, margin, right, hairline, 0.8);
    top = headerTop - 34;
  };

  const ensureSpace = (needed: number) => {
    if (top - needed < contentBottom) {
      createPage();
      drawContinuationHeader();
      return true;
    }
    return false;
  };

  const columns = { sku: 104, product: width - 104 - 52 - 76 - 92, quantity: 52, unitPrice: 76, amount: 92 };

  const drawTableHeader = () => {
    page.drawRectangle({ x: margin, y: top - 24, width, height: 24, color: petrol });
    const baseline = top - 15.5;
    const headerSize = 7.5;
    drawText(page, bold, "SKU", { x: margin + 8, y: baseline, size: headerSize, color: white });
    const productX = margin + columns.sku;
    drawText(page, bold, "Producto", { x: productX + 8, y: baseline, size: headerSize, color: white, maxWidth: columns.product - 16 });
    const quantityX = productX + columns.product;
    drawText(page, bold, "Cantidad", { x: quantityX + columns.quantity - 8, y: baseline, size: headerSize, color: white, align: "right" });
    const unitX = quantityX + columns.quantity;
    drawText(page, bold, "P. unitario", { x: unitX + columns.unitPrice - 8, y: baseline, size: headerSize, color: white, align: "right" });
    drawText(page, bold, "Importe", { x: right - 8, y: baseline, size: headerSize, color: white, align: "right" });
    top -= 24;
  };

  const drawLine = (line: SalePdfData["lines"][number]) => {
    const variant = line.productVariant;
    const colors = [variant.color.name, variant.secondaryColor?.name].filter(Boolean).join(" / ");
    const variantText = [`Talla ${variant.size.name}`, colors].filter(Boolean).join(" · ");
    const productX = margin + columns.sku;
    const quantityX = productX + columns.product;
    const unitX = quantityX + columns.quantity;

    const skuLines = wrapText(font, variant.sku, 8, columns.sku - 16, 2);
    const nameLines = wrapText(bold, variant.product.name, 8.5, columns.product - 16, 2);
    const variantLines = wrapText(font, variantText, 7.5, columns.product - 16, 2);
    const rowHeight = Math.max(34, nameLines.length * 10.5 + variantLines.length * 9.5 + 14, skuLines.length * 9.5 + 14);

    if (ensureSpace(rowHeight)) drawTableHeader();

    const y = top - 15;
    skuLines.forEach((text, index) => drawText(page, font, text, { x: margin + 8, y: y - index * 9.5, size: 8, color: ink }));
    nameLines.forEach((text, index) => drawText(page, bold, text, { x: productX + 8, y: y - index * 10.5, size: 8.5, color: petrol }));
    const variantY = y - nameLines.length * 10.5;
    variantLines.forEach((text, index) => drawText(page, font, text, { x: productX + 8, y: variantY - index * 9.5, size: 7.5, color: muted }));

    drawText(page, font, formatQuantity(String(line.quantity)), { x: quantityX + columns.quantity - 8, y, size: 8.5, color: ink, align: "right" });
    drawText(page, font, `${record.currency.symbol} ${formatUnitPrice(String(line.unitPrice))}`, { x: unitX + columns.unitPrice - 8, y, size: 8.5, color: ink, align: "right" });
    const amount = new Decimal(String(line.quantity)).mul(String(line.unitPrice));
    drawText(page, bold, `${record.currency.symbol} ${formatMoney(amount)}`, { x: right - 8, y, size: 8.5, color: petrol, align: "right" });

    drawRule(page, top - rowHeight, margin, right, hairline, 0.5);
    top -= rowHeight;
  };

  createPage();
  drawFirstHeader();

  const metaTop = top;
  const leftWidth = width * 0.54;
  drawText(page, bold, "Cliente", { x: margin, y: metaTop - 8, size: 7.5, color: muted });
  const nameLines = wrapText(bold, record.customer.name, 11.5, leftWidth, 2);
  nameLines.forEach((text, index) => drawText(page, bold, text, { x: margin, y: metaTop - 23 - index * 13.5, size: 11.5, color: petrol }));
  let leftY = metaTop - 23 - (nameLines.length - 1) * 13.5 - 14;
  drawText(page, font, `Documento ${record.customer.taxId ?? "—"}`, { x: margin, y: leftY, size: 8.5, color: ink, maxWidth: leftWidth });
  leftY -= 13;
  const addressLines = wrapText(font, record.customer.fiscalAddress ?? "—", 8.5, leftWidth, 2);
  addressLines.forEach((text, index) => drawText(page, font, text, { x: margin, y: leftY - index * 11, size: 8.5, color: muted }));

  const rightX = margin + width * 0.63;
  drawText(page, bold, "Datos de la venta", { x: rightX, y: metaTop - 8, size: 7.5, color: muted });
  const metaRows: [string, string][] = [
    ["Comprobante", documentName],
    ["Pedidos", record.salesOrders.map((item) => item.salesOrder.number).join(", ") || "—"],
    ["Fecha emisión", date.format(record.issueDate)],
    ["Vencimiento", record.dueDate ? date.format(record.dueDate) : "—"],
    ["Moneda", `${record.currency.code} (${record.currency.symbol})`],
    ["Forma de pago", paymentLabels[record.paymentMethod] ?? record.paymentMethod],
    ["Estado de pago", paymentStatusLabel],
  ];
  if (!record.currency.isBase && record.currency.code.toUpperCase() !== "PEN") metaRows.push(["Tipo de cambio", formatRate(String(record.exchangeRate))]);
  metaRows.forEach(([label, value], index) => {
    const y = metaTop - 22 - index * 13;
    drawText(page, font, label, { x: rightX, y, size: 7.5, color: muted, maxWidth: 74 });
    drawText(page, font, value, { x: rightX + 78, y, size: 8.5, color: ink, maxWidth: right - rightX - 78 });
  });

  const rightHeight = 22 + (metaRows.length - 1) * 13 + 16;
  const leftHeight = 23 + (nameLines.length - 1) * 13.5 + 14 + 13 + (addressLines.length - 1) * 11 + 16;
  top = metaTop - Math.max(rightHeight, leftHeight);
  drawTableHeader();
  record.lines.forEach(drawLine);

  const totals = saleTotals(
    record.lines.map((line) => ({ quantity: String(line.quantity), unitPrice: String(line.unitPrice) })),
    String(record.discountRate),
    String(record.taxRate),
    String(record.exchangeRate),
  );
  const paid = paymentSummary(totals.total, record.payments.map((payment) => ({ amount: String(payment.amount) })));

  const totalsWidth = 238;
  const totalsX = right - totalsWidth;
  const beforeTotal: [string, string][] = [
    ["Importe bruto", formatMoney(totals.gross)],
    [`Descuento (${formatPercentage(String(record.discountRate))} %)`, formatMoney(totals.discount.neg())],
    ["Subtotal", formatMoney(totals.subtotal)],
    [`IGV (${formatPercentage(String(record.taxRate))} %)`, formatMoney(totals.tax)],
  ];
  const afterTotal: [string, string][] = [
    ["Pagado", formatMoney(paid.paid)],
    ["Saldo pendiente", formatMoney(paid.balance)],
  ];
  const totalsHeight = (beforeTotal.length + afterTotal.length) * 19 + 32;
  top -= 10;
  ensureSpace(totalsHeight + 14);

  beforeTotal.forEach(([label, value], index) => {
    const y = top - 13;
    drawText(page, font, label, { x: totalsX, y, size: 8.5, color: muted, maxWidth: totalsWidth - 122 });
    drawText(page, font, `${record.currency.symbol} ${value}`, { x: right, y, size: 8.5, color: ink, align: "right" });
    if (index < beforeTotal.length - 1) drawRule(page, top - 19, totalsX, right, hairline, 0.5);
    top -= 19;
  });

  const totalTop = top;
  page.drawRectangle({ x: totalsX, y: totalTop - 32, width: totalsWidth, height: 32, color: ochre });
  drawText(page, bold, "TOTAL", { x: totalsX + 12, y: totalTop - 20.5, size: 9.5, color: white });
  drawText(page, bold, `${record.currency.symbol} ${formatMoney(totals.total)}`, { x: right - 12, y: totalTop - 21.5, size: 14, color: white, align: "right" });
  top = totalTop - 32;

  afterTotal.forEach(([label, value], index) => {
    const y = top - 13;
    drawText(page, font, label, { x: totalsX, y, size: 8.5, color: index === afterTotal.length - 1 ? petrol : muted });
    drawText(page, index === afterTotal.length - 1 ? bold : font, `${record.currency.symbol} ${value}`, { x: right, y, size: 8.5, color: index === afterTotal.length - 1 ? petrol : ink, align: "right" });
    if (index < afterTotal.length - 1) drawRule(page, top - 19, totalsX, right, hairline, 0.5);
    top -= 19;
  });
  top -= 12;

  if (record.payments.length) {
    ensureSpace(24 + record.payments.length * 20 + 10);
    drawRule(page, top, margin, right, hairline, 0.8);
    top -= 16;
    drawText(page, bold, "Pagos registrados", { x: margin, y: top - 8, size: 7.5, color: muted });
    top -= 20;
    const referenceX = margin + 170;
    drawText(page, font, "Fecha", { x: margin, y: top - 6, size: 7.5, color: muted });
    drawText(page, font, "Método", { x: margin + 70, y: top - 6, size: 7.5, color: muted });
    drawText(page, font, "Referencia", { x: referenceX, y: top - 6, size: 7.5, color: muted });
    drawText(page, font, "Importe", { x: right, y: top - 6, size: 7.5, color: muted, align: "right" });
    top -= 16;
    drawRule(page, top, margin, right, hairline, 0.5);
    record.payments.forEach((payment) => {
      if (ensureSpace(22)) {
        drawText(page, bold, "Pagos registrados", { x: margin, y: top - 8, size: 7.5, color: muted });
        top -= 20;
      }
      const y = top - 13;
      drawText(page, font, date.format(payment.paymentDate), { x: margin, y, size: 8.5, color: ink });
      drawText(page, font, paymentLabels[payment.method] ?? payment.method, { x: margin + 70, y, size: 8.5, color: ink, maxWidth: 92 });
      drawText(page, font, payment.reference || "—", { x: referenceX, y, size: 8.5, color: muted, maxWidth: right - referenceX - 90 });
      drawText(page, font, `${record.currency.symbol} ${formatMoney(String(payment.amount))}`, { x: right, y, size: 8.5, color: ink, align: "right" });
      drawRule(page, top - 20, margin, right, hairline, 0.5);
      top -= 20;
    });
    top -= 8;
  } else {
    top -= 4;
  }

  const noteLines = wrapText(font, record.notes || "Sin observaciones", 8.5, width, 4);
  const noteHeight = 16 + noteLines.length * 11 + 4;
  ensureSpace(noteHeight);
  drawText(page, bold, "Observaciones", { x: margin, y: top - 8, size: 7.5, color: muted });
  noteLines.forEach((text, index) => drawText(page, font, text, { x: margin, y: top - 21 - index * 11, size: 8.5, color: ink }));

  pages.forEach((current, index) => {
    drawFooter(current, font, {
      leftText: `Venta ${record.number} · ${documentName}`,
      pageNumber: index + 1,
      totalPages: pages.length,
      left: margin,
      right,
    });
  });

  document.setTitle(`Venta ${record.number}`);
  document.setAuthor(record.company.name);
  return document.save();
}
