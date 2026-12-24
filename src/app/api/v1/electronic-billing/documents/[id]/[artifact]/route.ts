import { prisma } from "@/lib/database/prisma";
import { apiError } from "@/lib/http/api-response";
import { requirePermission } from "@/modules/auth/application/session-service";
import { knownElectronicBillingError } from "@/modules/electronic-billing/application/electronic-billing-http";
import { downloadElectronicArtifact } from "@/modules/electronic-billing/application/electronic-document-service";
import { billingPdfFileName, isBillingPdfDesign, isBillingPdfFormat, sanitizeBillingFileName } from "@/modules/electronic-billing/domain/pdf";
import type { BillingPdfDesign, BillingPdfFormat } from "@/modules/electronic-billing/domain/types";

export async function GET(request: Request, context: { params: Promise<{ id: string; artifact: string }> }) {
  try {
    const user = await requirePermission("sales.read");
    const { id, artifact } = await context.params;
    if (artifact !== "pdf" && artifact !== "xml" && artifact !== "cdr") return apiError("ARTIFACT_NOT_FOUND", "El archivo solicitado no existe.", 404);
    const searchParams = new URL(request.url).searchParams;
    const rawFormato = searchParams.get("formato");
    const rawDiseno = searchParams.get("diseno");
    const rawDisposition = searchParams.get("disposition");
    if (artifact !== "pdf" && (rawFormato !== null || rawDiseno !== null || rawDisposition !== null)) {
      return apiError("ARTIFACT_PARAMS_NOT_SUPPORTED", "El formato, diseño y disposición solo pueden indicarse para archivos PDF.", 422);
    }
    let formato: BillingPdfFormat | undefined;
    if (rawFormato !== null) {
      if (!isBillingPdfFormat(rawFormato)) return apiError("PDF_FORMAT_INVALID", "Selecciona un tamaño PDF válido: A4, A5, ticket de 80 mm o ticket de 58 mm.", 422);
      formato = rawFormato;
    }
    let diseno: BillingPdfDesign | undefined;
    if (rawDiseno !== null) {
      if (!isBillingPdfDesign(rawDiseno)) return apiError("PDF_DESIGN_INVALID", "Selecciona un diseño PDF válido: corporativo, fiscal o comercial.", 422);
      diseno = rawDiseno;
    }
    let disposition: "inline" | "attachment" = "attachment";
    if (rawDisposition !== null) {
      if (rawDisposition !== "inline" && rawDisposition !== "attachment") return apiError("DISPOSITION_INVALID", "La disposición debe ser inline o attachment.", 422);
      disposition = rawDisposition;
    }
    const file = await downloadElectronicArtifact(prisma, user.companyId, id, artifact, { formato, diseno });
    const fileName = artifact === "pdf"
      ? (file.number ? billingPdfFileName(file.number, formato, diseno) : sanitizeBillingFileName(file.fileName ?? "comprobante.pdf"))
      : sanitizeBillingFileName(file.fileName ?? `${artifact}-${id}`);
    return new Response(file.bytes, {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const response = knownElectronicBillingError(error);
    if (response) return response;
    throw error;
  }
}
