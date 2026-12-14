import { z } from "zod";
import { productVariantCodePattern } from "../domain/product-sku";
import { variantCombinationKey } from "../domain/variant-combinations";

export const variantStockFields = {
  unitId: z.uuid(),
  minimumStock: z.union([z.string().trim(), z.number()]).transform(String)
    .pipe(z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/)).default("0"),
};

export const variantsSchema = z.array(z.object({
  sizeId: z.uuid(),
  colorId: z.uuid(),
  secondaryColorId: z.uuid().optional(),
  insertCode: z.string().trim().toUpperCase().regex(productVariantCodePattern).optional(),
  heelPolished: z.boolean().optional(),
  presentationCode: z.string().trim().toUpperCase().regex(productVariantCodePattern).optional(),
  displayName: z.string().trim().min(1).max(255).optional(),
})).min(1).superRefine((variants, context) => {
  const seen = new Set<string>();
  for (const [index, variant] of variants.entries()) {
    const key = variantCombinationKey(variant);
    if (seen.has(key) || variant.colorId === variant.secondaryColorId) {
      context.addIssue({ code: "custom", path: [index], message: "No repitas combinaciones ni selecciones el mismo color como C1 y C2." });
    }
    seen.add(key);
  }
});

export const addVariantsSchema = z.object({ ...variantStockFields, variants: variantsSchema });
