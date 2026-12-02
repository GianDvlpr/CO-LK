import type { Prisma } from "@prisma/client";

export function hasBlockingReferences(counts: readonly number[]) {
  return counts.some((count) => count > 0);
}

export async function countVariantReferences(tx: Prisma.TransactionClient, variantIds: string[]) {
  if (!variantIds.length) return [];
  return Promise.all([
    tx.salesOrderLine.count({ where: { productVariantId: { in: variantIds } } }),
    tx.quotationLine.count({ where: { productVariantId: { in: variantIds } } }),
    tx.saleLine.count({ where: { productVariantId: { in: variantIds } } }),
    tx.productionOrder.count({ where: { productVariantId: { in: variantIds } } }),
  ]);
}

export async function countInventoryItemReferences(tx: Prisma.TransactionClient, itemIds: string[]) {
  if (!itemIds.length) return [];
  const items = { in: itemIds };
  return Promise.all([
    tx.stockBalance.count({ where: { itemId: items } }),
    tx.stockMovement.count({ where: { itemId: items } }),
    tx.stockReservation.count({ where: { itemId: items } }),
    tx.inventoryLot.count({ where: { itemId: items } }),
    tx.inventoryAdjustmentLine.count({ where: { itemId: items } }),
    tx.purchaseLine.count({ where: { itemId: items } }),
    tx.recipeIngredient.count({ where: { itemId: items } }),
    tx.recipe.count({ where: { outputItemId: items } }),
    tx.productionMaterial.count({ where: { itemId: items } }),
    tx.productionOrder.count({ where: { OR: [{ materialItemId: items }, { outputItemId: items }] } }),
    tx.productionComponent.count({ where: { itemId: items } }),
    tx.salesOrderLine.count({ where: { OR: [{ fenceItemId: items }, { toeInsertItemId: items }, { heelInsertItemId: items }] } }),
    tx.inventoryFormula.count({ where: { outputItemId: items } }),
    tx.inventoryFormulaIngredient.count({ where: { itemId: items } }),
    tx.inventoryTransformationMaterial.count({ where: { itemId: items } }),
  ]);
}
