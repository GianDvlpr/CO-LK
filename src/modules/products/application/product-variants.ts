import { randomUUID } from "node:crypto";
import type { Color, Prisma, Product, Size } from "@prisma/client";
import { buildProductSku, normalizeVariantCode, productVariantColorLabel } from "../domain/product-sku";
import type { VariantCombination } from "../domain/variant-combinations";

export async function loadVariantCatalog(
  tx: Prisma.TransactionClient,
  companyId: string,
  unitId: string,
  variants: VariantCombination[],
) {
  const sizeIds = [...new Set(variants.map((variant) => variant.sizeId))];
  const colorIds = [...new Set(variants.flatMap(({ colorId, secondaryColorId }) => secondaryColorId ? [colorId, secondaryColorId] : [colorId]))];
  const [unit, sizes, colors] = await Promise.all([
    tx.unitOfMeasure.findFirst({ where: { id: unitId, companyId }, select: { id: true } }),
    tx.size.findMany({ where: { companyId, group: { not: "STANDARD" }, id: { in: sizeIds } } }),
    tx.color.findMany({ where: { companyId, id: { in: colorIds } } }),
  ]);
  return unit && sizes.length === sizeIds.length && colors.length === colorIds.length ? { sizes, colors } : null;
}

export async function createProductVariants(
  tx: Prisma.TransactionClient,
  product: Pick<Product, "id" | "companyId" | "matrixCode" | "name" | "material" | "active">,
  { sizes, colors }: { sizes: Size[]; colors: Color[] },
  { unitId, minimumStock, variants }: { unitId: string; minimumStock: string; variants: VariantCombination[] },
) {
  const sizesById = new Map(sizes.map((size) => [size.id, size]));
  const colorsById = new Map(colors.map((color) => [color.id, color]));
  const items: Prisma.InventoryItemCreateManyInput[] = [];
  const newVariants: Prisma.ProductVariantCreateManyInput[] = [];

  for (const variant of variants) {
    const size = sizesById.get(variant.sizeId)!;
    const color = colorsById.get(variant.colorId)!;
    const secondary = variant.secondaryColorId ? colorsById.get(variant.secondaryColorId)! : undefined;
    const insertCode = normalizeVariantCode(variant.insertCode);
    const presentationCode = normalizeVariantCode(variant.presentationCode);
    const sku = buildProductSku({ matrixCode: product.matrixCode, primaryColorCode: color.code, secondaryColorCode: secondary?.code, sizeCode: size.code, insertCode, heelPolished: variant.heelPolished, presentationCode });
    const inventoryItemId = randomUUID();
    items.push({
      id: inventoryItemId,
      companyId: product.companyId,
      code: sku,
      name: variant.displayName ?? `${product.name} · ${size.name} · ${productVariantColorLabel(color.name, secondary?.name)}`,
      type: "FINISHED_PRODUCT",
      componentMaterial: product.material,
      unitId,
      minimumStock,
      lotTrackingMode: "NONE",
      active: product.active,
    });
    newVariants.push({
      productId: product.id,
      sizeId: size.id,
      colorId: color.id,
      secondaryColorId: secondary?.id ?? null,
      insertCode: insertCode ?? null,
      heelPolished: variant.heelPolished ?? false,
      presentationCode: presentationCode ?? null,
      displayName: variant.displayName ?? null,
      inventoryItemId,
      sku,
      active: product.active,
    });
  }

  await tx.inventoryItem.createMany({ data: items });
  await tx.productVariant.createMany({ data: newVariants });
  return newVariants.map(({ sku }) => sku);
}
