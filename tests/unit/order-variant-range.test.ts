import { describe, expect, it } from "vitest";
import { orderVariantRangeGroupKey, sortOrderRangeVariants, variantsInInclusiveRange, type OrderRangeVariant } from "@/modules/orders/domain/order-variant-range";

const variant = (id: string, code: string, numericValue: number, group: "WOMEN" | "MEN" = "WOMEN"): OrderRangeVariant => ({
  id,
  product: { id: "product-1" },
  size: { code, name: code, group, numericValue },
  color: { code: "NEG" },
});

describe("rango de variantes para pedidos", () => {
  it("ordena las tallas y devuelve un rango inclusivo aunque se seleccione al revés", () => {
    const variants = [variant("d40", "D40", 40), variant("d38", "D38", 38), variant("d39", "D39", 39)];

    expect(sortOrderRangeVariants(variants).map((item) => item.id)).toEqual(["d38", "d39", "d40"]);
    expect(variantsInInclusiveRange(variants, "d40", "d38").map((item) => item.id)).toEqual(["d38", "d39", "d40"]);
  });

  it("separa el mismo número cuando pertenece a Dama o Caballero", () => {
    expect(orderVariantRangeGroupKey(variant("d40", "D40", 40, "WOMEN")))
      .not.toBe(orderVariantRangeGroupKey(variant("c40", "C40", 40, "MEN")));
  });

  it("separa colores y acabados distintos del mismo producto", () => {
    const base = variant("base", "D39", 39);
    expect(orderVariantRangeGroupKey(base)).not.toBe(orderVariantRangeGroupKey({ ...base, id: "other", color: { code: "ROJ" } }));
    expect(orderVariantRangeGroupKey(base)).not.toBe(orderVariantRangeGroupKey({ ...base, id: "polished", heelPolished: true }));
  });
});
