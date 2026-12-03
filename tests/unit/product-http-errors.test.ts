import { afterEach, describe, expect, it, vi } from "vitest";
import { apiJson } from "@/components/common/quick-create/api";
import { productWriteError } from "@/modules/products/application/product-write-error";

afterEach(() => vi.unstubAllGlobals());

describe("errores al guardar productos", () => {
  it("identifica el enum desactualizado al intentar guardar RB y devuelve JSON", async () => {
    const response = productWriteError(new Error('invalid input value for enum "ComponentMaterial": "RB"'), "create");
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: "PRODUCT_RB_NOT_AVAILABLE", message: expect.stringContaining("material RB") },
    });
  });

  it("muestra el error del servidor y maneja las respuestas que no son JSON", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { message: "El material RB todavía no está disponible." } }, { status: 503 }))
      .mockResolvedValueOnce(new Response("Internal Server Error", { status: 500 })));

    await expect(apiJson("/api/v1/products")).rejects.toThrow("El material RB todavía no está disponible.");
    await expect(apiJson("/api/v1/products")).rejects.toThrow("No se pudo completar la operación.");
  });
});
