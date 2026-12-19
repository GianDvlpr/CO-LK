import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { prisma } from "@/lib/database/prisma";
import { apiError } from "@/lib/http/api-response";
import { pdfContentDisposition } from "@/lib/pdf/disposition";
import { requirePermission } from "@/modules/auth/application/session-service";
import { getRequestIp, getRequestUserAgent } from "@/modules/auth/application/request-metadata";
import { knownQuotationError } from "@/modules/quotations/application/quotation-http";
import { buildQuotationPdf } from "@/modules/quotations/application/quotation-pdf";
import { effectiveQuotationStatus } from "@/modules/quotations/domain/quotation-calculations";

async function loadBrandLogo(request: Request): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(join(process.cwd(), "public", "brand", "lk-logo.jpeg")));
  } catch {
    try {
      const response = await fetch(new URL("/brand/lk-logo.jpeg", request.url));
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
    } catch {
      return undefined;
    }
    return undefined;
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission("quotations.print");
    const { id } = await context.params;
    const record = await prisma.quotation.findFirst({
      where: { id, companyId: user.companyId },
      include: { company: true, customer: true, currency: true, lines: { include: { productVariant: { include: { product: true, size: true, color: true, secondaryColor: true } } }, orderBy: { productVariant: { sku: "asc" } } } },
    });
    if (!record) return apiError("QUOTATION_NOT_FOUND", "La cotización no existe.", 404);
    const logo = await loadBrandLogo(request);
    const pdf = await buildQuotationPdf({ ...record, status: effectiveQuotationStatus(record.status, record.validUntil) }, { logo });
    await prisma.auditLog.create({ data: { companyId: user.companyId, userId: user.id, module: "quotations", entity: "Quotation", entityId: record.id, action: "EXPORT", ipAddress: getRequestIp(request), userAgent: getRequestUserAgent(request), requestPath: new URL(request.url).pathname, afterData: { number: record.number, format: "PDF" } } });
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": pdfContentDisposition(request, `cotizacion-${record.number}.pdf`), "cache-control": "no-store" } });
  } catch (error) {
    const response = knownQuotationError(error);
    if (response) return response;
    throw error;
  }
}
