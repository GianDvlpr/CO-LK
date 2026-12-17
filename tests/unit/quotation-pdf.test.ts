import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildQuotationPdf, type QuotationPdfData } from "@/modules/quotations/application/quotation-pdf";

async function pdfText(pdf: Uint8Array) {
  const document = await PDFDocument.load(pdf);
  const chunks: string[] = [];
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    if (object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) continue;
    try {
      chunks.push(Buffer.from(decodePDFRawStream(object).decode()).toString("latin1"));
    } catch {
      continue;
    }
  }
  return chunks.join("\n");
}

function containsText(streamText: string, value: string) {
  const hex = Buffer.from(value, "latin1").toString("hex").toLowerCase();
  return streamText.toLowerCase().includes(hex);
}

function makeLine(index: number): QuotationPdfData["lines"][number] {
  return {
    quantity: "12",
    unitPrice: "6.50000",
    productVariant: {
      sku: `I00${index.toString().padStart(2, "0")}-NEG-D39`,
      product: { name: `Suela Urbana ${index + 1}` },
      size: { name: "D39" },
      color: { name: "Negro" },
      secondaryColor: index % 2 === 0 ? { name: "Naranja" } : null,
    },
  };
}

function makeRecord(lines: QuotationPdfData["lines"]): QuotationPdfData {
  return {
    number: "COT-2026-000001",
    status: "SENT",
    issueDate: new Date("2026-12-05T12:00:00Z"),
    validUntil: new Date("2026-12-20T12:00:00Z"),
    promisedAt: new Date("2026-12-18T12:00:00Z"),
    exchangeRate: "3.750",
    discountRate: "5",
    taxRate: "18",
    paymentTerms: "50% adelantado, saldo contra entrega",
    deliveryTerms: "Entrega en almacén del cliente",
    notes: "Pedido sujeto a disponibilidad de color.",
    company: { name: "LK INNOVACION", taxId: "20100000001" },
    customer: {
      code: "CLI-000101",
      name: "Calzados Centro SAC",
      taxId: "20500000011",
      fiscalAddress: "Av. Gamarra 540, La Victoria",
    },
    currency: { code: "PEN", symbol: "S/", isBase: true },
    lines,
  };
}

const record = makeRecord([makeLine(0)]);

describe("Cotización PDF", () => {
  it("genera un PDF A4 válido de una página con pocas líneas", async () => {
    const pdf = await buildQuotationPdf(record);
    expect(new TextDecoder().decode(pdf.slice(0, 4))).toBe("%PDF");
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBe(1);
    const { width, height } = document.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("incrusta el logo cuando se proporciona", async () => {
    const logo = new Uint8Array(await readFile(resolve(process.cwd(), "public/brand/lk-logo.jpeg")));
    const pdf = await buildQuotationPdf(record, { logo });
    expect(Buffer.from(pdf).toString("latin1")).toContain("/Subtype /Image");
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBe(1);
  });

  it("no incrusta imagen cuando no hay logo", async () => {
    const pdf = await buildQuotationPdf(record);
    expect(Buffer.from(pdf).toString("latin1")).not.toContain("/Subtype /Image");
  });

  it("continúa en otra página si el logo no es una imagen válida", async () => {
    const pdf = await buildQuotationPdf(record, { logo: new Uint8Array([1, 2, 3]) });
    expect(new TextDecoder().decode(pdf.slice(0, 4))).toBe("%PDF");
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBe(1);
  });

  it("genera páginas de continuación cuando hay muchas líneas", async () => {
    const pdf = await buildQuotationPdf(makeRecord(Array.from({ length: 40 }, (_, index) => makeLine(index))));
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBeGreaterThan(1);
    for (let index = 0; index < document.getPageCount(); index += 1) {
      const { width, height } = document.getPage(index).getSize();
      expect(Math.round(width)).toBe(595);
      expect(Math.round(height)).toBe(842);
    }
  });

  it("omite el tipo de cambio cuando la moneda es soles", async () => {
    const text = await pdfText(await buildQuotationPdf(record));
    expect(containsText(text, "Tipo de cambio")).toBe(false);
  });

  it("omite el tipo de cambio para PEN aunque isBase sea falso", async () => {
    const pdf = await buildQuotationPdf({
      ...makeRecord([makeLine(0)]),
      currency: { code: "PEN", symbol: "S/", isBase: false },
    });
    const text = await pdfText(pdf);
    expect(containsText(text, "Tipo de cambio")).toBe(false);
  });

  it("muestra el nombre de la empresa en dos líneas", async () => {
    const pdf = await buildQuotationPdf({
      ...makeRecord([makeLine(0)]),
      company: { name: "LK Innovacion de Suelas para Calzado E.I.R.L.", taxId: "20100000001" },
    });
    const text = await pdfText(pdf);
    expect(containsText(text, "LK Innovacion de Suelas para Calzado E.I.R.L.")).toBe(false);
    expect(containsText(text, "LK Innovacion de Suelas")).toBe(true);
    expect(containsText(text, "para Calzado E.I.R.L.")).toBe(true);
  });

  it("muestra el tipo de cambio cuando la moneda no es soles", async () => {
    const pdf = await buildQuotationPdf({
      ...makeRecord([makeLine(0)]),
      currency: { code: "USD", symbol: "$", isBase: false },
    });
    const text = await pdfText(pdf);
    expect(containsText(text, "Tipo de cambio")).toBe(true);
  });

  it("titula la columna Producto sin mencionar variante", async () => {
    const text = await pdfText(await buildQuotationPdf(record));
    expect(containsText(text, "Producto / variante")).toBe(false);
    expect(containsText(text, "Producto")).toBe(true);
  });

  it("no muestra el código del cliente", async () => {
    const text = await pdfText(await buildQuotationPdf(record));
    expect(containsText(text, "Código")).toBe(false);
    expect(containsText(text, "CLI-000101")).toBe(false);
  });

  it("muestra el SKU completo sin partir un SKU de longitud media", async () => {
    const lines = [{ ...makeLine(0), productVariant: { ...makeLine(0).productVariant, sku: "A0924RB-NEG-D39" } }];
    const text = await pdfText(await buildQuotationPdf(makeRecord(lines)));
    expect(containsText(text, "A0924RB-NEG-D39")).toBe(true);
  });
});
