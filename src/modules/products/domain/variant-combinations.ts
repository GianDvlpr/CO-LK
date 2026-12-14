import { footwearSizeGroups, type FootwearSizeGroup, type ProductSizeGroup } from "./size-groups";
import { normalizeVariantCode } from "./product-sku";

export type VariantCombination = { sizeId: string; colorId: string; secondaryColorId?: string | null; insertCode?: string | null; heelPolished?: boolean; presentationCode?: string | null; displayName?: string | null };

export type SizeRange = { group: FootwearSizeGroup; from: number; to: number };

type CatalogSize = { id: string; group: ProductSizeGroup; numericValue?: number | null };

export function variantCombinationKey(variant: VariantCombination) {
  const parts = [variant.sizeId, variant.colorId, variant.secondaryColorId ?? "", normalizeVariantCode(variant.insertCode) ?? ""];
  if (variant.heelPolished) parts.push("PUL");
  const presentationCode = normalizeVariantCode(variant.presentationCode);
  if (presentationCode) parts.push("PRES", presentationCode);
  return parts.join(":");
}

export function sizesInRange<T extends CatalogSize>(sizes: T[], range: Partial<SizeRange>) {
  const { group, from, to } = range;
  if (!group || from === undefined || to === undefined || from > to) return [];
  return sizes.filter((size) => size.group === group && size.numericValue != null
    && size.numericValue >= from && size.numericValue <= to);
}

export function buildVariantCombinations(
  sizes: CatalogSize[],
  selections: Array<Partial<SizeRange> & { colorIds?: string[]; secondaryColorId?: string; insertCode?: string }>,
) {
  const combinations = new Map<string, VariantCombination>();
  for (const selection of selections) {
    for (const size of sizesInRange(sizes, selection)) {
      for (const colorId of selection.colorIds ?? []) {
        const variant = {
          sizeId: size.id, colorId, secondaryColorId: selection.secondaryColorId,
          ...(selection.insertCode?.trim() ? { insertCode: normalizeVariantCode(selection.insertCode) } : {}),
        };
        combinations.set(variantCombinationKey(variant), variant);
      }
    }
  }
  return [...combinations.values()];
}

export function productSizeGroups(sizes: { group: ProductSizeGroup }[], fallback: ProductSizeGroup) {
  const groups = new Set(sizes.map((size) => size.group));
  return groups.size ? [...footwearSizeGroups, "STANDARD" as const].filter((group) => groups.has(group)) : [fallback];
}
