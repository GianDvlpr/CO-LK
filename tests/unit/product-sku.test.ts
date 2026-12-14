import { describe, expect, it } from "vitest";
import { buildProductSku, normalizeMatrixCode } from "@/modules/products/domain/product-sku";
import { buildVariantCombinations, variantCombinationKey } from "@/modules/products/domain/variant-combinations";
import { buildGroupedSizeCode, groupedSizeSortOrder, parseGroupedSizeCode, sizeGroupLabel, sizeGroupOptions } from "@/modules/products/domain/size-groups";

describe("SKU de productos", () => {
  it("distingue presentaciones con la misma matriz, talla y color", () => {
    const base = { matrixCode: "A0830T", primaryColorCode: "NEG", sizeCode: "C38" };
    expect(buildProductSku({ ...base, presentationCode: " cerdob " })).toBe("A0830T-NEG-C38-PRES-CERDOB");
    expect(buildProductSku(base)).toBe("A0830T-NEG-C38");
    expect(variantCombinationKey({ sizeId: "38", colorId: "neg", presentationCode: "CERDOB" }))
      .not.toBe(variantCombinationKey({ sizeId: "38", colorId: "neg" }));
  });

  it("genera SKU monocolor con matriz, color y talla", () => {
    expect(buildProductSku({ matrixCode: "I0034", primaryColorCode: "NEG", sizeCode: "D39" })).toBe("I0034-NEG-D39");
  });

  it("incluye C1 y C2 para una suela bicolor", () => {
    expect(buildProductSku({ matrixCode: "I0034", primaryColorCode: "NEG", secondaryColorCode: "ROJ", sizeCode: "C39" })).toBe("I0034-NEG-ROJ-C39");
  });

  it("distingue insertos para la misma talla y color", () => {
    const sku = { matrixCode: "A1056T", primaryColorCode: "TOF", sizeCode: "C39" };
    expect(buildProductSku({ ...sku, insertCode: " mar " })).toBe("A1056T-TOF-C39-INS-MAR");
    expect(buildProductSku({ ...sku, insertCode: "TOF" })).toBe("A1056T-TOF-C39-INS-TOF");
    expect(buildProductSku(sku)).toBe("A1056T-TOF-C39");

    const range = { group: "MEN" as const, from: 39, to: 39, colorIds: ["toffi"] };
    const variants = buildVariantCombinations(
      [{ id: "c39", group: "MEN", numericValue: 39 }],
      [{ ...range, insertCode: "MAR" }, { ...range, insertCode: " mar " }, { ...range, insertCode: "TOF" }, range],
    );
    expect(variants.map(variantCombinationKey)).toEqual(["c39:toffi::MAR", "c39:toffi::TOF", "c39:toffi::"]);
  });

  it("normaliza el código interno de matriz", () => {
    expect(normalizeMatrixCode(" matriz í-34 ")).toBe("MATRIZ-I-34");
  });

  it("conserva el SKU original y el SKU con pulido de talón para la misma combinación", () => {
    const sku = { matrixCode: "A1776T", primaryColorCode: "TFH", sizeCode: "C38" };
    expect(buildProductSku(sku)).toBe("A1776T-TFH-C38");
    expect(buildProductSku({ ...sku, heelPolished: true })).toBe("A1776T-TFH-C38-PUL");
    expect(buildProductSku({ ...sku, insertCode: "MAR", heelPolished: true })).toBe("A1776T-TFH-C38-INS-MAR-PUL");
    const variant = { sizeId: "c38", colorId: "toffi-hueso" };
    expect(variantCombinationKey(variant)).toBe(variantCombinationKey({ ...variant, heelPolished: false }));
    expect(variantCombinationKey(variant)).not.toBe(variantCombinationKey({ ...variant, heelPolished: true }));
  });

  it("genera códigos diferentes para el mismo número según el grupo", () => {
    expect(buildGroupedSizeCode("WOMEN", 40)).toBe("D40");
    expect(buildGroupedSizeCode("MEN", 40)).toBe("C40");
    expect(parseGroupedSizeCode("j35")).toEqual({ group: "YOUTH", numericValue: 35 });
    expect(sizeGroupLabel("CHILD")).toBe("Niño");
  });

  it("admite tallas que la empresa agrega fuera del catálogo inicial", () => {
    expect(buildGroupedSizeCode("YOUTH", 39)).toBe("J39");
    expect(parseGroupedSizeCode("C45")).toEqual({ group: "MEN", numericValue: 45 });
    expect(() => buildGroupedSizeCode("YOUTH", 0)).toThrow("SIZE_OUT_OF_GROUP_RANGE");
    expect(() => buildGroupedSizeCode("YOUTH", 100)).toThrow("SIZE_OUT_OF_GROUP_RANGE");
    expect(parseGroupedSizeCode("C38.5")).toBeNull();
    expect(parseGroupedSizeCode("C 45")).toBeNull();
  });

  it("admite la talla C44 y conserva su código en el SKU", () => {
    const sizeCode = buildGroupedSizeCode("MEN", 44);
    expect(sizeCode).toBe("C44");
    expect(parseGroupedSizeCode(sizeCode)).toEqual({ group: "MEN", numericValue: 44 });
    expect(buildProductSku({ matrixCode: "L0034RB", primaryColorCode: "MARCL", sizeCode }))
      .toBe("L0034RB-MARCL-C44");
  });

  it("admite la talla Juvenil J38 y la distingue de Caballero C38", () => {
    const sizeCode = buildGroupedSizeCode("YOUTH", 38);
    expect(sizeCode).toBe("J38");
    expect(buildGroupedSizeCode("MEN", 38)).toBe("C38");
    expect(parseGroupedSizeCode(sizeCode)).toEqual({ group: "YOUTH", numericValue: 38 });
    expect(buildProductSku({ matrixCode: "I0034", primaryColorCode: "NEG", sizeCode })).toBe("I0034-NEG-J38");
  });

  it("admite la talla Juvenil J33 y la distingue de Niño N33", () => {
    const sizeCode = buildGroupedSizeCode("YOUTH", 33);
    expect(sizeCode).toBe("J33");
    expect(buildGroupedSizeCode("CHILD", 33)).toBe("N33");
    expect(parseGroupedSizeCode(sizeCode)).toEqual({ group: "YOUTH", numericValue: 33 });
    expect(buildProductSku({ matrixCode: "I0034", primaryColorCode: "NEG", sizeCode })).toBe("I0034-NEG-J33");
  });

  it("identifica Bebé con códigos B20–B26 y distingue B26 de Niño N26", () => {
    expect(sizeGroupOptions[0]).toEqual({ value: "BABY", label: "Bebé" });
    for (let size = 20; size <= 26; size++) {
      const code = buildGroupedSizeCode("BABY", size);
      expect(code).toBe(`B${size}`);
      expect(parseGroupedSizeCode(code.toLowerCase())).toEqual({ group: "BABY", numericValue: size });
    }
    expect(buildGroupedSizeCode("CHILD", 26)).toBe("N26");
    expect(buildProductSku({ matrixCode: "Y001", primaryColorCode: "NEG", sizeCode: "B26" })).toBe("Y001-NEG-B26");
    expect(groupedSizeSortOrder("BABY", 26)).toBe(26);
    expect(groupedSizeSortOrder("CHILD", 26)).toBe(1026);
    expect(groupedSizeSortOrder("MEN", 44)).toBe(4044);
  });
});
