import { Prisma } from "@prisma/client";
import { apiError } from "@/lib/http/api-response";

export function productWriteError(error: unknown, action: "create" | "update") {
  if (error instanceof Error && error.message.includes("invalid input value for enum")
    && error.message.includes("ComponentMaterial") && /\bRB\b/.test(error.message)) {
    return apiError("PRODUCT_RB_NOT_AVAILABLE", "La base de datos todavía no está actualizada para guardar productos con material RB.", 503);
  }

  console.error("products.write.failed", {
    action,
    code: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "UNKNOWN",
  });
  return apiError("PRODUCT_WRITE_FAILED", "No se pudo guardar el producto. Intenta nuevamente.", 500);
}
