import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { destroyOrderSourceImage, uploadOrderSourceImage } from "@/lib/cloudinary/server";
import { hasValidImageSignature, isAllowedProductImageMimeType, PRODUCT_IMAGE_MAX_BYTES } from "@/lib/cloudinary/image-validation";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { createAlreadyProducedOrderSale, OrderImageImportError } from "@/modules/orders/application/order-image-import";

export const runtime = "nodejs";

const decimal = z.union([z.string().trim().min(1), z.number()]);
const payloadSchema = z.object({
  customerId: z.uuid(),
  customerBrandId: z.uuid().nullable().optional(),
  requestedAt: z.coerce.date(),
  currencyId: z.uuid(),
  exchangeRate: decimal,
  documentType: z.enum(["INVOICE", "RECEIPT"]),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"]),
  provider: z.enum(["openai", "anthropic"]),
  extractedData: z.unknown(),
  lines: z.array(z.object({
    productVariantId: z.uuid(),
    fenceItemId: z.uuid().nullable().optional(),
    toeInsertItemId: z.uuid().nullable().optional(),
    heelInsertItemId: z.uuid().nullable().optional(),
    quantity: decimal,
    unitPrice: decimal,
    sourceRowIndex: z.number().int().min(0),
    material: z.string().trim().max(200).nullable(),
    hasFence: z.boolean().nullable(),
    colorMode: z.enum(["UNICOLOR", "BICOLOR"]).nullable(),
  })).min(1).max(100),
});

export async function POST(request: Request) {
  let uploadedPublicId: string | undefined;
  try {
    requireSameOrigin(request);
    const user = await requirePermission("orders.create");
    if (!user.permissions.includes("sales.create")) return apiError("FORBIDDEN", "También necesitas permiso para crear ventas.", 403);
    const form = await request.formData();
    const file = form.get("file");
    const rawPayload = form.get("payload");
    let json: unknown = null;
    try { json = typeof rawPayload === "string" ? JSON.parse(rawPayload) : null; } catch { json = null; }
    const parsed = payloadSchema.safeParse(json);
    if (!parsed.success) return apiError("VALIDATION_ERROR", "Revisa cliente, fecha, moneda, variantes, cantidades y precios.", 400);
    if (!(file instanceof File) || file.size === 0) return apiError("ORDER_IMAGE_REQUIRED", "La foto original es obligatoria.", 400);
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) return apiError("ORDER_IMAGE_TOO_LARGE", "La imagen no puede superar 5 MB.", 413);
    if (!isAllowedProductImageMimeType(file.type)) return apiError("ORDER_IMAGE_TYPE", "Solo se permiten imágenes JPEG, PNG o WebP.", 415);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidImageSignature(bytes, file.type)) return apiError("ORDER_IMAGE_SIGNATURE", "El contenido del archivo no coincide con una imagen permitida.", 422);

    const uploaded = await uploadOrderSourceImage({ bytes, mimeType: file.type, companyId: user.companyId, publicId: `order-source-${randomUUID()}` });
    uploadedPublicId = uploaded.public_id;
    const result = await createAlreadyProducedOrderSale(prisma, {
      ...parsed.data,
      companyId: user.companyId,
      userId: user.id,
      source: {
        publicId: uploaded.public_id,
        secureUrl: uploaded.secure_url,
        fileName: file.name.slice(0, 255),
        mimeType: file.type,
        sizeBytes: uploaded.bytes,
      },
    });
    return apiSuccess(result, 201);
  } catch (error) {
    if (uploadedPublicId) await destroyOrderSourceImage(uploadedPublicId).catch(() => undefined);
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof OrderImageImportError) return apiError(error.code, error.message, error.status);
    if (error instanceof Error && error.message === "CLOUDINARY_NOT_CONFIGURED") return apiError("CLOUDINARY_NOT_CONFIGURED", "Cloudinary debe estar configurado para conservar la foto original.", 503);
    throw error;
  }
}
