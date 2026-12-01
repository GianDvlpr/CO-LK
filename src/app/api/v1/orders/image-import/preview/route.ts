import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { hasValidImageSignature, isAllowedProductImageMimeType, PRODUCT_IMAGE_MAX_BYTES } from "@/lib/cloudinary/image-validation";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requireSameOrigin } from "@/modules/auth/application/request-security";
import { requirePermission } from "@/modules/auth/application/session-service";
import { OrderImageImportError, previewOrderImage } from "@/modules/orders/application/order-image-import";

export const runtime = "nodejs";

const providerSchema = z.enum(["openai", "anthropic"]);

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await requirePermission("orders.create");
    if (!user.permissions.includes("sales.create")) return apiError("FORBIDDEN", "También necesitas permiso para crear ventas.", 403);
    const form = await request.formData();
    const file = form.get("file");
    const provider = providerSchema.safeParse(form.get("provider"));
    if (!(file instanceof File) || file.size === 0) return apiError("ORDER_IMAGE_REQUIRED", "Selecciona una foto del formato.", 400);
    if (!provider.success) return apiError("ORDER_IMAGE_PROVIDER_REQUIRED", "Selecciona ChatGPT o Claude para analizar la foto.", 400);
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) return apiError("ORDER_IMAGE_TOO_LARGE", "La imagen no puede superar 5 MB.", 413);
    if (!isAllowedProductImageMimeType(file.type)) return apiError("ORDER_IMAGE_TYPE", "Solo se permiten imágenes JPEG, PNG o WebP.", 415);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidImageSignature(bytes, file.type)) return apiError("ORDER_IMAGE_SIGNATURE", "El contenido del archivo no coincide con una imagen permitida.", 422);
    return apiSuccess(await previewOrderImage(prisma, { companyId: user.companyId, provider: provider.data, bytes, mimeType: file.type }));
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    if (error instanceof OrderImageImportError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}
