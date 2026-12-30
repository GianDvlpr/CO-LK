import { Prisma } from "@prisma/client";
import { apiError } from "@/lib/http/api-response";

export function productWriteError(error: unknown, action: "create" | "update") {
  if (error instanceof Error && error.message.includes("invalid input value for enum") && error.message.includes("ComponentMaterial")) {
    const material = /\b(RB|EXP)\b/.exec(error.message)?.[1];
    if (material) return apiError(`PRODUCT_${material}_NOT_AVAILABLE`, `La base de datos todavía no está actualizada para guardar productos con material ${material}.`, 503);
  }

  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "UNKNOWN";
  const detail = error instanceof Error ? error.message : null;
  console.error("products.write.failed", {
    action,
    code,
    name: error instanceof Error ? error.name : typeof error,
    message: detail,
    stack: error instanceof Error ? error.stack : undefined,
  });
  const exposeDetail = detail !== null && process.env.NODE_ENV !== "production";
  return apiError(
    "PRODUCT_WRITE_FAILED",
    exposeDetail ? `No se pudo guardar el producto. Intenta nuevamente. (${detail})` : "No se pudo guardar el producto. Intenta nuevamente.",
    500,
    exposeDetail ? { detail } : undefined,
  );
}
