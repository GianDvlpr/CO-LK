import { describe, expect, it } from "vitest";
import { hasBlockingReferences } from "@/modules/products/application/product-removal";

describe("eliminación segura de productos", () => {
  it("permite eliminar cuando no existe ninguna referencia", () => {
    expect(hasBlockingReferences([0, 0, 0, 0])).toBe(false);
  });

  it("bloquea el borrado al detectar cualquier referencia histórica", () => {
    expect(hasBlockingReferences([0, 0, 1, 0])).toBe(true);
  });

  it("tolera una lista vacía para productos sin variantes", () => {
    expect(hasBlockingReferences([])).toBe(false);
  });
});
