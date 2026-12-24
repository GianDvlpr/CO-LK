import { describe, expect, it } from "vitest";
import { BILLING_PDF_DESIGNS, BILLING_PDF_FORMATS, billingPdfFileName, isBillingPdfDesign, isBillingPdfFormat, sanitizeBillingFileName, supportsBillingPdf } from "@/modules/electronic-billing/domain/pdf";

describe("tamaños de PDF", () => {
  it("reconoce los cuatro tamaños válidos", () => {
    expect(BILLING_PDF_FORMATS).toEqual(["a4", "a5", "ticket-80", "ticket-58"]);
    for (const value of BILLING_PDF_FORMATS) expect(isBillingPdfFormat(value)).toBe(true);
  });

  it("rechaza tamaños inválidos", () => {
    for (const value of ["letter", "A4", "", null, undefined, 4]) expect(isBillingPdfFormat(value)).toBe(false);
  });
});

describe("diseños de PDF", () => {
  it("reconoce los tres diseños válidos", () => {
    expect(BILLING_PDF_DESIGNS).toEqual(["corporativo", "fiscal", "comercial"]);
    for (const value of BILLING_PDF_DESIGNS) expect(isBillingPdfDesign(value)).toBe(true);
  });

  it("rechaza diseños inválidos o ausentes", () => {
    for (const value of ["minimal", "CORPORATIVO", null, undefined, 3]) expect(isBillingPdfDesign(value)).toBe(false);
  });
});

describe("nombre de archivo del PDF", () => {
  it("arma nombres con tamaño y diseño", () => {
    expect(billingPdfFileName("F004-00000123", "a5", "comercial")).toBe("F004-00000123-a5-comercial.pdf");
    expect(billingPdfFileName("F004-00000123", "a5")).toBe("F004-00000123-a5.pdf");
  });

  it("sanitiza el número y cae a un nombre genérico sin él", () => {
    expect(sanitizeBillingFileName('a/b\\c "d')).toBe("a_b_c__d");
    expect(billingPdfFileName("F004/ 123", "a4", "fiscal")).toBe("F004__123-a4-fiscal.pdf");
    expect(billingPdfFileName(null, "a4")).toBe("comprobante-a4.pdf");
    expect(billingPdfFileName(undefined)).toBe("comprobante.pdf");
  });
});

describe("soporte por tipo", () => {
  it("admite los nueve tipos con representación impresa", () => {
    for (const kind of ["INVOICE", "RECEIPT", "CREDIT_NOTE", "DEBIT_NOTE", "SENDER_GUIDE", "CARRIER_GUIDE", "RETENTION", "PERCEPTION", "PURCHASE_SETTLEMENT"]) {
      expect(supportsBillingPdf(kind)).toBe(true);
    }
  });

  it("excluye resúmenes, bajas y reversiones", () => {
    for (const kind of ["DAILY_SUMMARY", "VOIDED_DOCUMENT", "REVERSION", ""]) expect(supportsBillingPdf(kind)).toBe(false);
  });
});
