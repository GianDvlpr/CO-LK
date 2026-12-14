import type { ProductSizeGroup } from "@/modules/products/domain/size-groups";

export type OrderRangeVariant = {
  id: string;
  insertCode?: string | null;
  heelPolished?: boolean;
  presentationCode?: string | null;
  product: { id: string };
  size: { code: string; name: string; group: ProductSizeGroup; numericValue?: number | null };
  color: { code: string };
  secondaryColor?: { code: string } | null;
};

export function orderVariantRangeGroupKey(variant: OrderRangeVariant) {
  return [
    variant.product.id,
    variant.size.group,
    variant.color.code,
    variant.secondaryColor?.code ?? "",
    variant.insertCode ?? "",
    variant.heelPolished ? "PUL" : "",
    variant.presentationCode ?? "",
  ].join("|");
}

export function sortOrderRangeVariants<T extends OrderRangeVariant>(variants: T[]) {
  return [...variants].sort((left, right) => {
    const leftNumber = left.size.numericValue;
    const rightNumber = right.size.numericValue;
    if (leftNumber != null && rightNumber != null && leftNumber !== rightNumber) return leftNumber - rightNumber;
    return left.size.code.localeCompare(right.size.code, "es", { numeric: true });
  });
}

export function variantsInInclusiveRange<T extends OrderRangeVariant>(variants: T[], fromId: string, toId: string) {
  const sorted = sortOrderRangeVariants(variants);
  const fromIndex = sorted.findIndex((variant) => variant.id === fromId);
  const toIndex = sorted.findIndex((variant) => variant.id === toId);
  if (fromIndex < 0 || toIndex < 0) return [];
  return sorted.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1);
}
