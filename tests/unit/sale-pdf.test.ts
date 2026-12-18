import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildSalePdf, type SalePdfData } from "@/modules/sales/application/sale-pdf";
import { containsText, pdfText } from "./helpers/pdf-text";

function makeLine(index: number): SalePdfData["lines"][number] {
  return {
    quantity: "12",
    unitPrice: "6.50000",
    productVariant: {
      sku: index === 0 ? "A0924RB-NEG-D39" : `I00${index.toString().padStart(2, "0")}-NEG-D39`,
      product: { name: `Suela Urbana ${index + 1}` },
      size: { name: "D39" },
      color: { name: "Negro" },
      secondaryColor: index % 2 === 0 ? { name: "Naranja" } : null,
    },
  };
}

function makeRecord(): SalePdfData {
  return {
    number: "VTA-2026-000001",
    status: "ISSUED",
    paymentStatus: "PARTIAL",
    documentType: "INVOICE",
    documentSeries: "F001",
    documentNumber: "123",
    issueDate: new Date("2026-12-05T12:00:00Z"),
    dueDate: new Date("2026-12-20T12:00:00Z"),
    exchangeRate: "3.750",
    discountRate: "5",
    taxRate: "18",
    paymentMethod: "CREDIT",
    notes: "Pago sujeto a confirmación.",
    company: { name: "LK Innovacion de Suelas para Calzado E.I.R.L.", taxId: "20100000001" },
    customer: {
      code: "CLI-000101",
      name: "Calzados Centro SAC",
      taxId: "20500000011",
      fiscalAddress: "Av. Gamarra 540, La Victoria",
    },
    currency: { code: "PEN", symbol: "S/", isBase: true },
    salesOrders: [{ salesOrder: { number: "PED-2026-000001" } }],
    lines: [makeLine(0), makeLine(1)],
    payments: [{ amount: "100", paymentDate: new Date("2026-12-10T12:00:00Z"), method: "TRANSFER", reference: "OP-001" }],
  };
}

const record = makeRecord();

describe("Venta PDF", () => {
  it("genera un PDF A4 válido de una página", async () => {
    const pdf = await buildSalePdf(record);
    expect(new TextDecoder().decode(pdf.slice(0, 4))).toBe("%PDF");
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBe(1);
    const { width, height } = document.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("incluye pie con paginación", async () => {
    const text = await pdfText(await buildSalePdf(record));
    expect(containsText(text, "Página 1 de 1")).toBe(true);
  });

  it("titula la columna Producto y muestra el SKU completo", async () => {
    const text = await pdfText(await buildSalePdf(record));
    expect(containsText(text, "Producto / variante")).toBe(false);
    expect(containsText(text, "Producto")).toBe(true);
    expect(containsText(text, "A0924RB-NEG-D39")).toBe(true);
  });

  it("traduce los estados de venta y pago", async () => {
    const text = await pdfText(await buildSalePdf(record));
    expect(containsText(text, "Emitida")).toBe(true);
    expect(containsText(text, "Parcial")).toBe(true);
    expect(containsText(text, "Factura")).toBe(true);
  });

  it("omite el tipo de cambio cuando la moneda es soles", async () => {
    const text = await pdfText(await buildSalePdf(record));
    expect(containsText(text, "Tipo de cambio")).toBe(false);
  });

  it("muestra el tipo de cambio para moneda extranjera", async () => {
    const text = await pdfText(await buildSalePdf({ ...record, currency: { code: "USD", symbol: "$", isBase: false } }));
    expect(containsText(text, "Tipo de cambio")).toBe(true);
  });

  it("genera páginas de continuación cuando hay muchas líneas", async () => {
    const pdf = await buildSalePdf({ ...record, lines: Array.from({ length: 40 }, (_, index) => makeLine(index)) });
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBeGreaterThan(1);
    for (let index = 0; index < document.getPageCount(); index += 1) {
      const { width, height } = document.getPage(index).getSize();
      expect(Math.round(width)).toBe(595);
      expect(Math.round(height)).toBe(842);
    }
  });
});
