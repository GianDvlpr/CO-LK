import Decimal from "decimal.js";
import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage } from "pdf-lib";
import { formatMoney, formatPercentage, formatQuantity, formatRate, formatUnitPrice } from "@/lib/format/number";
import { balancedTwoLines, drawFooter, drawPageBackground, drawRule, drawText, wrapText } from "@/lib/pdf/primitives";
import { A4, hairline, ink, muted, ochre, ochreSoft, petrol, white } from "@/lib/pdf/theme";
import { sanitizeWinAnsi } from "@/lib/pdf/winansi";
import { quotationTotals } from "@/modules/quotations/domain/quotation-calculations";

const margin = 40;
const contentBottom = 52;
const logoTile = rgb(247 / 255, 247 / 255, 247 / 255);

export type QuotationPdfData = {
  number: string;
  status: string;
  issueDate: Date;
  validUntil: Date;
  promisedAt: Date | null;
  exchangeRate: unknown;
  discountRate: unknown;
  taxRate: unknown;
  paymentTerms: string | null;
  deliveryTerms: string | null;
  notes: string | null;
  company: { name: string; taxId: string | null };
  customer: { code: string; name: string; taxId: string | null; fiscalAddress: string | null };
  currency: { code: string; symbol: string; isBase: boolean };
  lines: { quantity: unknown; unitPrice: unknown; productVariant: { sku: string; product: { name: string }; size: { name: string }; color: { name: string }; secondaryColor: { name: string } | null } }[];
};

export type QuotationPdfOptions = { logo?: Uint8Array };

const date = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const statusLabels: Record<string, string> = {
  DRAFT: "Borrador",
  SENT: "Enviada",
  APPROVED: "Aprobada",
  CONVERTED: "Convertida",
  REJECTED: "Rechazada",
  EXPIRED: "Vencida",
};

export async function buildQuotationPdf(record: QuotationPdfData, options: QuotationPdfOptions = {}) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | null = null;
  if (options.logo && options.logo.byteLength > 0) {
    try {
      logo = await document.embedJpg(options.logo);
    } catch {
      logo = null;
    }
  }

  const width = A4[0] - margin * 2;
  const right = margin + width;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let top = 0;

  const createPage = () => {
    page = document.addPage(A4);
    drawPageBackground(page, A4);
    pages.push(page);
  };

  const drawLogo = (x: number, topY: number, size: number) => {
    if (logo) {
      const ratio = logo.width / logo.height;
      let h = size;
      let w = h * ratio;
      if (w > size) {
        w = size;
        h = w / ratio;
      }
      page.drawRectangle({ x, y: topY - size, width: size, height: size, color: logoTile });
      page.drawImage(logo, { x: x + (size - w) / 2, y: topY - size + (size - h) / 2, width: w, height: h });
      return size;
    }
    page.drawRectangle({ x, y: topY - size, width: size, height: size, color: petrol });
    const monogram = "LK";
    const sizeText = size * 0.38;
    const textWidth = bold.widthOfTextAtSize(monogram, sizeText);
    page.drawText(monogram, { x: x + (size - textWidth) / 2, y: topY - size + (size - sizeText) / 2 + 1.5, size: sizeText, font: bold, color: white });
    return size;
  };

  const drawFirstHeader = () => {
    const headerTop = A4[1] - 26;
    const logoWidth = drawLogo(margin, headerTop, 52);
    const brandX = margin + logoWidth + 12;
    const brandWidth = right - brandX - 165;
    const companyLines = balancedTwoLines(bold, record.company.name, 12.5, brandWidth);
    const nameStart = headerTop - 16;
    companyLines.forEach((line, index) => drawText(page, bold, line, { x: brandX, y: nameStart - index * 14, size: 12.5, color: petrol }));
    if (record.company.taxId) drawText(page, font, `RUC ${record.company.taxId}`, { x: brandX, y: nameStart - companyLines.length * 14 + 1, size: 8.5, color: muted, maxWidth: brandWidth });

    drawText(page, bold, "COTIZACIÓN", { x: right, y: headerTop - 17, size: 19, color: petrol, align: "right" });
    drawText(page, bold, record.number, { x: right, y: headerTop - 31, size: 9.5, color: ink, align: "right" });

    const status = sanitizeWinAnsi(statusLabels[record.status] ?? record.status);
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
    let x = margin;
    if (logo) {
      drawLogo(x, headerTop, 22);
      x += 30;
    } else {
      drawText(page, bold, "LK", { x, y: headerTop - 14, size: 10, color: petrol });
      x += 22;
    }
    drawText(page, bold, record.company.name, { x, y: headerTop - 13, size: 8.5, color: petrol, maxWidth: width - 190 });
    drawText(page, bold, `Cotización ${record.number}`, { x: right, y: headerTop - 13, size: 8.5, color: petrol, align: "right" });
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

  const drawLine = (line: QuotationPdfData["lines"][number]) => {
    const variant = line.productVariant;
    const colors = [variant.color.name, variant.secondaryColor?.name].filter(Boolean).join(" / ");
    const variantText = [`Talla ${variant.size.name}`, colors].filter(Boolean).join(" · ");
    const productX = margin + columns.sku;
    const quantityX = productX + columns.product;
    const unitX = quantityX + columns.quantity;

    const skuLines = wrapText(font, variant.sku, 8, columns.sku - 16, 2);
    const nameLines = wrapText(bold, variant.product.name, 8.5, columns.product - 16, 2);
    const variantLines = wrapText(font, variantText, 7.5, columns.product - 16, 2);
    const bodyHeight = nameLines.length * 10.5 + variantLines.length * 9.5 + 14;
    const rowHeight = Math.max(34, bodyHeight, skuLines.length * 9.5 + 14);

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
  const customerLine = `Documento ${record.customer.taxId ?? "—"}`;
  drawText(page, font, customerLine, { x: margin, y: leftY, size: 8.5, color: ink, maxWidth: leftWidth });
  leftY -= 13;
  const addressLines = wrapText(font, record.customer.fiscalAddress ?? "—", 8.5, leftWidth, 2);
  addressLines.forEach((text, index) => drawText(page, font, text, { x: margin, y: leftY - index * 11, size: 8.5, color: muted }));

  const rightX = margin + width * 0.63;
  drawText(page, bold, "Datos de la cotización", { x: rightX, y: metaTop - 8, size: 7.5, color: muted });
  const metaRows: [string, string][] = [
    ["Fecha emisión", date.format(record.issueDate)],
    ["Válida hasta", date.format(record.validUntil)],
    ["Fecha de entrega", record.promisedAt ? date.format(record.promisedAt) : "Por coordinar"],
    ["Moneda", `${record.currency.code} (${record.currency.symbol})`],
  ];
  if (!record.currency.isBase && record.currency.code.toUpperCase() !== "PEN") metaRows.push(["Tipo de cambio", formatRate(String(record.exchangeRate))]);
  metaRows.forEach(([label, value], index) => {
    const y = metaTop - 22 - index * 13;
    drawText(page, font, label, { x: rightX, y, size: 7.5, color: muted, maxWidth: 72 });
    drawText(page, font, value, { x: rightX + 76, y, size: 8.5, color: ink, maxWidth: right - rightX - 76 });
  });

  top = metaTop - 86;
  drawTableHeader();
  record.lines.forEach(drawLine);

  const totals = quotationTotals(
    record.lines.map((line) => ({ quantity: String(line.quantity), unitPrice: String(line.unitPrice) })),
    String(record.discountRate),
    String(record.taxRate),
    String(record.exchangeRate),
  );

  const totalsWidth = 238;
  const totalsX = right - totalsWidth;
  const totalRows: [string, string][] = [
    ["Importe bruto", formatMoney(totals.gross)],
    [`Descuento (${formatPercentage(String(record.discountRate))} %)`, formatMoney(totals.discount.neg())],
    ["Subtotal", formatMoney(totals.subtotal)],
    [`IGV (${formatPercentage(String(record.taxRate))} %)`, formatMoney(totals.tax)],
  ];
  const totalsHeight = totalRows.length * 19 + 32 + (record.currency.isBase ? 0 : 16);
  top -= 10;
  ensureSpace(totalsHeight + 14);
  totalRows.forEach(([label, value], index) => {
    const y = top - 13;
    drawText(page, font, label, { x: totalsX, y, size: 8.5, color: muted, maxWidth: totalsWidth - 122 });
    drawText(page, font, `${record.currency.symbol} ${value}`, { x: right, y, size: 8.5, color: ink, align: "right" });
    if (index < totalRows.length - 1) drawRule(page, top - 19, totalsX, right, hairline, 0.5);
    top -= 19;
  });

  const totalTop = top;
  page.drawRectangle({ x: totalsX, y: totalTop - 32, width: totalsWidth, height: 32, color: ochre });
  drawText(page, bold, "TOTAL", { x: totalsX + 12, y: totalTop - 20.5, size: 9.5, color: white });
  drawText(page, bold, `${record.currency.symbol} ${formatMoney(totals.total)}`, { x: right - 12, y: totalTop - 21.5, size: 14, color: white, align: "right" });
  top = totalTop - 32;
  if (!record.currency.isBase) {
    drawText(page, font, "Equivalente en PEN", { x: totalsX, y: top - 11, size: 8, color: muted });
    drawText(page, font, `S/ ${formatMoney(totals.totalPen)}`, { x: right, y: top - 11, size: 8.5, color: ink, align: "right" });
    top -= 16;
  }
  top -= 12;

  const half = (width - 24) / 2;
  const detailBlocks: { label: string; value: string; x: number; width: number }[] = [
    { label: "Condiciones de pago", value: record.paymentTerms || "Por coordinar", x: margin, width: half },
    { label: "Condiciones de entrega", value: record.deliveryTerms || "Por coordinar", x: margin + half + 24, width: half },
  ];
  const detailLines = detailBlocks.map((block) => wrapText(font, block.value, 8.5, block.width, 4));
  const detailHeight = 16 + Math.max(...detailLines.map((lines) => lines.length)) * 11 + 10;
  ensureSpace(detailHeight + 14);
  drawRule(page, top, margin, right, hairline, 0.8);
  top -= 14;
  detailBlocks.forEach((block, blockIndex) => {
    drawText(page, bold, block.label, { x: block.x, y: top - 8, size: 7.5, color: muted });
    detailLines[blockIndex]!.forEach((text, index) => drawText(page, font, text, { x: block.x, y: top - 21 - index * 11, size: 8.5, color: ink }));
  });
  top -= detailHeight;

  const noteLines = wrapText(font, record.notes || "Sin observaciones", 8.5, width, 5);
  const noteHeight = 16 + noteLines.length * 11 + 6;
  ensureSpace(noteHeight);
  drawText(page, bold, "Observaciones", { x: margin, y: top - 8, size: 7.5, color: muted });
  noteLines.forEach((text, index) => drawText(page, font, text, { x: margin, y: top - 21 - index * 11, size: 8.5, color: ink }));
  top -= noteHeight;

  pages.forEach((current, index) => {
    drawFooter(current, font, {
      leftText: `Cotización ${record.number} · Válida hasta ${date.format(record.validUntil)}`,
      pageNumber: index + 1,
      totalPages: pages.length,
      left: margin,
      right,
    });
  });

  document.setTitle(`Cotización ${record.number}`);
  document.setAuthor(record.company.name);
  return document.save();
}
