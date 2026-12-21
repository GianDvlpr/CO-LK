import { describe, expect, it } from "vitest";
import { suggestInventoryRecipeYield } from "@/modules/recipes/domain/recipe-yield";

describe("rendimiento sugerido de recetas de almacén", () => {
  it("suma los kilos sin incluir la esencia de vainilla", () => {
    const result = suggestInventoryRecipeYield([
      { name: "CAUCHO NATURAL", unit: "kg", quantity: "6.2" },
      { name: "CAUCHO SBR", unit: "kg", quantity: "9.1" },
      { name: "RESTO DE INGREDIENTES", unit: "kg", quantity: "13" },
      { name: "ESENCIA VAINILLA (1)", unit: "L", quantity: "0.3" },
    ], "kg");

    expect(result.quantity?.toString()).toBe("28.3");
    expect(result.hasUnitMismatch).toBe(false);
    expect(result.excludesVanilla).toBe(true);
  });

  it("conserva el aviso cuando otro ingrediente usa una unidad diferente", () => {
    const result = suggestInventoryRecipeYield([
      { name: "CAUCHO NATURAL", unit: "kg", quantity: "6.2" },
      { name: "ESENCIA DE VAINILLA", unit: "L", quantity: "0.3" },
      { name: "ACEITE", unit: "L", quantity: "0.5" },
    ], "kg");

    expect(result.quantity).toBeUndefined();
    expect(result.hasUnitMismatch).toBe(true);
  });

  it("omite la sugerencia si la vainilla es el único ingrediente", () => {
    expect(suggestInventoryRecipeYield([{ name: "Vainilla", unit: "kg", quantity: 1 }], "kg").quantity).toBeUndefined();
  });
});
