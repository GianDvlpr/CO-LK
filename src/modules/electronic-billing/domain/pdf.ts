import type { BillingPdfDesign, BillingPdfFormat, ElectronicDocumentKind } from "./types";

export const BILLING_PDF_FORMATS: readonly BillingPdfFormat[] = ["a4", "a5", "ticket-80", "ticket-58"];
export const BILLING_PDF_DESIGNS: readonly BillingPdfDesign[] = ["corporativo", "fiscal", "comercial"];

export function isBillingPdfFormat(value: unknown): value is BillingPdfFormat {
  return typeof value === "string" && (BILLING_PDF_FORMATS as readonly string[]).includes(value);
}

export function isBillingPdfDesign(value: unknown): value is BillingPdfDesign {
  return typeof value === "string" && (BILLING_PDF_DESIGNS as readonly string[]).includes(value);
}

export const BILLING_PDF_FORMAT_LABELS: Record<BillingPdfFormat, string> = {
  a4: "A4",
  a5: "A5",
  "ticket-80": "Ticket 80 mm",
  "ticket-58": "Ticket 58 mm",
};

export const BILLING_PDF_DESIGN_LABELS: Record<BillingPdfDesign, string> = {
  corporativo: "Corporativo limpio",
  fiscal: "Fiscal compacto",
  comercial: "Comercial",
};

export const ELECTRONIC_KIND_LABELS: Record<string, string> = {
  INVOICE: "Factura",
  RECEIPT: "Boleta",
  CREDIT_NOTE: "Nota de crédito",
  DEBIT_NOTE: "Nota de débito",
  SENDER_GUIDE: "Guía remitente",
  CARRIER_GUIDE: "Guía transportista",
  RETENTION: "Retención",
  PERCEPTION: "Percepción",
  PURCHASE_SETTLEMENT: "Liquidación de compra",
  DAILY_SUMMARY: "Resumen diario",
  VOIDED_DOCUMENT: "Comunicación de baja",
  REVERSION: "Reversión",
};

export const PDF_KINDS: readonly ElectronicDocumentKind[] = [
  "INVOICE",
  "RECEIPT",
  "CREDIT_NOTE",
  "DEBIT_NOTE",
  "SENDER_GUIDE",
  "CARRIER_GUIDE",
  "RETENTION",
  "PERCEPTION",
  "PURCHASE_SETTLEMENT",
];

export function supportsBillingPdf(kind: string): boolean {
  return (PDF_KINDS as readonly string[]).includes(kind);
}

export function sanitizeBillingFileName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "_");
}

export function billingPdfFileName(number: string | null | undefined, formato?: BillingPdfFormat, diseno?: BillingPdfDesign | null): string {
  const base = number?.trim() ? sanitizeBillingFileName(number.trim()) : "comprobante";
  return `${base}${formato ? `-${formato}` : ""}${diseno ? `-${diseno}` : ""}.pdf`;
}
