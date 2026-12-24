import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requirePermission: vi.fn(), downloadElectronicArtifact: vi.fn() }));

vi.mock("@/lib/database/prisma", () => ({ prisma: {} }));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/modules/electronic-billing/application/electronic-document-service", () => ({ downloadElectronicArtifact: mocks.downloadElectronicArtifact }));

import { GET } from "@/app/api/v1/electronic-billing/documents/[id]/[artifact]/route";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { ElectronicBillingError } from "@/modules/electronic-billing/application/errors";

const pdfFile = { bytes: new ArrayBuffer(8), contentType: "application/pdf", fileName: "F004-12.pdf", kind: "INVOICE", number: "F004-00000123" };

function call(path: string) {
  const artifact = path.includes("/xml") ? "xml" : "pdf";
  return GET(new Request(`https://app.test${path}`), { params: Promise.resolve({ id: "doc-1", artifact }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requirePermission.mockResolvedValue({ companyId: "company-a" });
  mocks.downloadElectronicArtifact.mockResolvedValue(pdfFile);
});

describe("GET /electronic-billing/documents/[id]/[artifact]", () => {
  it("sirve el PDF embebido con tamaño y diseño, nombre legible y encabezados seguros", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=a5&diseno=comercial&disposition=inline");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe('inline; filename="F004-00000123-a5-comercial.pdf"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.downloadElectronicArtifact).toHaveBeenCalledWith({}, "company-a", "doc-1", "pdf", { formato: "a5", diseno: "comercial" });
  });

  it("descarga con attachment por defecto y transmite la selección", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=ticket-80&diseno=fiscal");

    expect(response.headers.get("content-disposition")).toBe('attachment; filename="F004-00000123-ticket-80-fiscal.pdf"');
    expect(mocks.downloadElectronicArtifact).toHaveBeenCalledWith({}, "company-a", "doc-1", "pdf", { formato: "ticket-80", diseno: "fiscal" });
  });

  it("permite omitir diseno para que API-SUNAT aplique el diseño de la empresa", async () => {
    await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=a4&disposition=attachment");

    expect(mocks.downloadElectronicArtifact).toHaveBeenCalledWith({}, "company-a", "doc-1", "pdf", { formato: "a4", diseno: undefined });
  });

  it("rechaza tamaños inválidos con 422", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=letter");

    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("PDF_FORMAT_INVALID");
  });

  it("rechaza diseños inválidos con 422", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?diseno=minimal");

    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("PDF_DESIGN_INVALID");
  });

  it("rechaza disposiciones inválidas con 422", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?disposition=inline2");

    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("DISPOSITION_INVALID");
  });

  it("rechaza formato, diseño o disposición en XML con 422", async () => {
    const response = await call("/api/v1/electronic-billing/documents/doc-1/xml?formato=a4");

    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("ARTIFACT_PARAMS_NOT_SUPPORTED");
  });

  it("exige autenticación", async () => {
    mocks.requirePermission.mockRejectedValue(new AuthError("UNAUTHENTICATED", "Debes iniciar sesión.", 401));

    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf");

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHENTICATED");
  });

  it("aisla por empresa: consulta con el companyId de la sesión", async () => {
    await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=a4");

    expect(mocks.downloadElectronicArtifact).toHaveBeenCalledWith(expect.anything(), "company-a", expect.anything(), expect.anything(), expect.anything());
  });

  it("responde 404 cuando el documento no tiene ID remoto", async () => {
    mocks.downloadElectronicArtifact.mockRejectedValue(new ElectronicBillingError("BILLING_DOCUMENT_NOT_FOUND", "El archivo solicitado todavía no está disponible.", 404, false));

    const response = await call("/api/v1/electronic-billing/documents/doc-1/pdf?formato=a4");

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("BILLING_DOCUMENT_NOT_FOUND");
  });
});
