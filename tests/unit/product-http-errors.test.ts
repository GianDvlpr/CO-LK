import { afterEach, describe, expect, it, vi } from "vitest";
import { apiJson } from "@/components/common/quick-create/api";
import { productWriteError } from "@/modules/products/application/product-write-error";
import { componentMaterialSchema, productMaterialSchema } from "@/modules/products/application/material-schema";
import { componentMaterialOptions, productMaterialOptions } from "@/modules/products/domain/product-material";

afterEach(() => vi.unstubAllGlobals());

describe("errores al guardar productos", () => {
  it("guarda el material legado PVC como Expanso en productos y componentes", () => {
    expect(productMaterialSchema.parse("PVC")).toBe("EXP");
    expect(componentMaterialSchema.parse("PVC")).toBe("EXP");
    expect(productMaterialSchema.parse("EXP")).toBe("EXP");
    expect(componentMaterialSchema.safeParse("RB").success).toBe(false);
  });

  it("ofrece Exp con el código EXP en ambos selectores de material", () => {
    for (const options of [productMaterialOptions, componentMaterialOptions]) {
      expect(options).toContainEqual({ label: "Exp", value: "EXP" });
      expect(options.map(({ value }) => value)).not.toContain("PVC");
    }
  });

  it.each(["RB", "EXP"])("identifica el enum desactualizado al intentar guardar %s y devuelve JSON", async (material) => {
    const response = productWriteError(new Error(`invalid input value for enum "ComponentMaterial": "${material}"`), "create");
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: `PRODUCT_${material}_NOT_AVAILABLE`, message: expect.stringContaining(`material ${material}`) },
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
