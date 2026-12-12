import { hash } from "@node-rs/argon2";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import defaultPlantTypes from "./default-plant-types.json" with { type: "json" };

loadEnv({ path: ".env.local", quiet: true });

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no está configurada.");

const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) });
const DEMO_COMPANY_NAME = "LK INNOVACION · DEMO";
const DEMO_COMPANY_TAX_ID = "DEMO-LK-INNOVACION";
const DEMO_USERNAME = (process.env.DEMO_USERNAME ?? "demo").trim().toLowerCase();
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "Demo123!";

const permissionCodes = [
  "dashboard.read", "catalogs.read", "catalogs.manage",
  "users.read", "users.create", "users.update", "users.deactivate",
  "roles.read", "roles.manage",
  "sessions.read", "sessions.revoke",
  "audit.read",
  "purchases.read", "purchases.create", "purchases.update", "purchases.submit", "purchases.approve", "purchases.reject", "purchases.reverse", "purchases.export",
  "inventory.read", "inventory.create_item", "inventory.image_manage", "inventory.adjust_request", "inventory.adjust_approve", "inventory.adjust_value_request", "inventory.adjust_value_approve", "inventory.opening_import", "inventory.export",
  "recipes.read", "recipes.create", "recipes.update", "recipes.activate", "recipes.archive", "recipes.export",
  "costs.read", "costs.manage",
  "production.read", "production.create", "production.release", "production.start", "production.complete", "production.cancel", "production.scrap",
  "machinery.read", "machinery.create", "machinery.maintenance",
  "products.read", "products.create", "products.update", "products.image_manage", "products.export",
  "quotations.read", "quotations.create", "quotations.update", "quotations.send", "quotations.approve", "quotations.reject", "quotations.convert", "quotations.print",
  "sales.read", "sales.create", "sales.update", "sales.issue", "sales.void", "sales.payment", "sales.print",
  "orders.read", "orders.create", "orders.update", "orders.confirm", "orders.link_production", "orders.dispatch", "orders.deliver", "orders.cancel", "orders.export",
  "pick_pack.read", "pick_pack.create", "pick_pack.update", "pick_pack.ready", "pick_pack.print",
  "calendar.read", "calendar.create", "calendar.update", "calendar.delete",
  "whiteboard.read", "whiteboard.manage",
  "imports.read", "imports.preview", "imports.confirm",
] as const;

function relativeDate(days: number, hour = 10) {
  const value = new Date();
  value.setDate(value.getDate() + days);
  value.setHours(hour, 0, 0, 0);
  return value;
}

function relativeHours(hours: number) {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

async function removeDemoCompany() {
  const demo = await prisma.company.findFirst({ where: { name: DEMO_COMPANY_NAME, taxId: DEMO_COMPANY_TAX_ID } });
  if (!demo) return false;
  await prisma.calendarEvent.deleteMany({ where: { companyId: demo.id } });
  await prisma.importJob.deleteMany({ where: { companyId: demo.id } });
  await prisma.productImage.deleteMany({ where: { product: { companyId: demo.id } } });
  await prisma.pickPackOrder.deleteMany({ where: { companyId: demo.id } });
  await prisma.sale.deleteMany({ where: { companyId: demo.id } });
  await prisma.salesOrder.deleteMany({ where: { companyId: demo.id } });
  await prisma.stockReservation.deleteMany({ where: { warehouse: { companyId: demo.id } } });
  await prisma.productionOrder.deleteMany({ where: { companyId: demo.id } });
  await prisma.stockMovement.deleteMany({ where: { warehouse: { companyId: demo.id } } });
  await prisma.stockBalance.deleteMany({ where: { warehouse: { companyId: demo.id } } });
  await prisma.purchase.deleteMany({ where: { companyId: demo.id } });
  await prisma.inventoryAdjustment.deleteMany({ where: { companyId: demo.id } });
  await prisma.inventoryTransformation.deleteMany({ where: { companyId: demo.id } });
  await prisma.recipe.deleteMany({ where: { companyId: demo.id } });
  await prisma.product.deleteMany({ where: { companyId: demo.id } });
  await prisma.inventoryLot.deleteMany({ where: { warehouse: { companyId: demo.id } } });
  await prisma.inventoryItem.deleteMany({ where: { companyId: demo.id } });
  await prisma.company.delete({ where: { id: demo.id } });
  return true;
}

type PurchaseSeedLine = {
  itemId: string;
  presentationType: string;
  presentationQty: number;
  contentPerUnit: number;
  pricePerBaseUnit: number;
};

function purchaseLineData(lines: PurchaseSeedLine[]) {
  return lines.map((line, index) => {
    const receivedQuantity = line.presentationQty * line.contentPerUnit;
    const subtotal = receivedQuantity * line.pricePerBaseUnit;
    const taxAmount = subtotal * 0.18;
    return {
      itemId: line.itemId,
      lineNumber: index + 1,
      presentationType: line.presentationType,
      presentationQty: line.presentationQty,
      contentPerUnit: line.contentPerUnit,
      receivedQuantity,
      pricePerBaseUnit: line.pricePerBaseUnit,
      taxRate: 18,
      subtotal,
      taxAmount,
      total: subtotal + taxAmount,
    };
  });
}

function purchaseTotals(lines: ReturnType<typeof purchaseLineData>) {
  const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const taxAmount = lines.reduce((sum, line) => sum + line.taxAmount, 0);
  return { subtotal, taxAmount, total: subtotal + taxAmount };
}

function numeric(value: { toString(): string } | number) {
  return Number(value.toString());
}

async function nextPostingSequence(companyId: string) {
  const counter = await prisma.correlativeCounter.upsert({
    where: { companyId_scope_year: { companyId, scope: "INVENTORY_POSTING", year: 0 } },
    update: { value: { increment: 1 } },
    create: { companyId, scope: "INVENTORY_POSTING", year: 0, value: 1 },
  });
  return BigInt(counter.value);
}

async function postIncoming(input: { companyId: string; userId: string; warehouseId: string; itemId: string; quantity: number; unitCost: number; type: "PURCHASE_RECEIPT" | "PRODUCTION_OUTPUT" | "ADJUSTMENT_IN" | "TRANSFORMATION_OUTPUT"; referenceType: string; referenceId: string; occurredAt?: Date }) {
  const current = await prisma.stockBalance.findFirst({ where: { warehouseId: input.warehouseId, itemId: input.itemId, lotId: null } });
  const currentQuantity = numeric(current?.onHandQuantity ?? 0);
  const currentValue = numeric(current?.inventoryValue ?? 0);
  const movementValue = input.quantity * input.unitCost;
  const onHandQuantity = currentQuantity + input.quantity;
  const inventoryValue = currentValue + movementValue;
  const averageUnitCost = onHandQuantity === 0 ? 0 : inventoryValue / onHandQuantity;
  if (current) await prisma.stockBalance.update({ where: { id: current.id }, data: { onHandQuantity, inventoryValue, averageUnitCost } });
  else await prisma.stockBalance.create({ data: { warehouseId: input.warehouseId, itemId: input.itemId, lotId: null, onHandQuantity, inventoryValue, averageUnitCost } });
  await prisma.stockMovement.create({ data: { itemId: input.itemId, warehouseId: input.warehouseId, type: input.type, quantity: input.quantity, unitCost: input.unitCost, movementValue, balanceAfter: onHandQuantity, valueAfter: inventoryValue, averageCostAfter: averageUnitCost, referenceType: input.referenceType, referenceId: input.referenceId, occurredAt: input.occurredAt, postingSequence: await nextPostingSequence(input.companyId), createdById: input.userId } });
}

async function reserveStock(input: { warehouseId: string; itemId: string; quantity: number; referenceType: string; referenceId: string }) {
  const balance = await prisma.stockBalance.findFirst({ where: { warehouseId: input.warehouseId, itemId: input.itemId, lotId: null } });
  if (!balance || numeric(balance.onHandQuantity) - numeric(balance.reservedQuantity) < input.quantity) throw new Error(`Stock demo insuficiente para ${input.itemId}.`);
  await prisma.stockBalance.update({ where: { id: balance.id }, data: { reservedQuantity: { increment: input.quantity } } });
  await prisma.stockReservation.create({ data: { warehouseId: input.warehouseId, itemId: input.itemId, quantity: input.quantity, referenceType: input.referenceType, referenceId: input.referenceId } });
}

async function postOutgoing(input: { companyId: string; userId: string; warehouseId: string; itemId: string; quantity: number; reservedQuantity?: number; type: "PRODUCTION_CONSUMPTION" | "SALES_DISPATCH" | "TRANSFORMATION_CONSUMPTION"; referenceType: string; referenceId: string; occurredAt?: Date }) {
  const balance = await prisma.stockBalance.findFirst({ where: { warehouseId: input.warehouseId, itemId: input.itemId, lotId: null } });
  if (!balance || numeric(balance.onHandQuantity) < input.quantity) throw new Error(`Stock demo insuficiente para ${input.itemId}.`);
  const unitCost = numeric(balance.averageUnitCost);
  const onHandQuantity = numeric(balance.onHandQuantity) - input.quantity;
  const movementValue = input.quantity * unitCost;
  const inventoryValue = onHandQuantity === 0 ? 0 : Math.max(0, numeric(balance.inventoryValue) - movementValue);
  const reservedQuantity = Math.max(0, numeric(balance.reservedQuantity) - (input.reservedQuantity ?? 0));
  await prisma.stockBalance.update({ where: { id: balance.id }, data: { onHandQuantity, reservedQuantity, inventoryValue, averageUnitCost: onHandQuantity === 0 ? 0 : unitCost } });
  await prisma.stockMovement.create({ data: { itemId: input.itemId, warehouseId: input.warehouseId, type: input.type, quantity: -input.quantity, unitCost, movementValue: -movementValue, balanceAfter: onHandQuantity, valueAfter: inventoryValue, averageCostAfter: onHandQuantity === 0 ? 0 : unitCost, referenceType: input.referenceType, referenceId: input.referenceId, occurredAt: input.occurredAt, postingSequence: await nextPostingSequence(input.companyId), createdById: input.userId } });
}

async function approveDemoPurchase(companyId: string, purchaseId: string, userId: string) {
  const purchase = await prisma.purchase.findFirstOrThrow({ where: { id: purchaseId, companyId }, include: { lines: true } });
  for (const line of purchase.lines) await postIncoming({ companyId, userId, warehouseId: purchase.warehouseId, itemId: line.itemId, quantity: numeric(line.receivedQuantity), unitCost: numeric(line.pricePerBaseUnit) * (1 + numeric(line.taxRate) / 100) * numeric(purchase.exchangeRate), type: "PURCHASE_RECEIPT", referenceType: "PURCHASE", referenceId: purchase.id, occurredAt: purchase.receptionDate });
  await prisma.purchase.update({ where: { id: purchase.id }, data: { status: "APPROVED" } });
  await prisma.purchaseApproval.create({ data: { purchaseId: purchase.id, userId, status: "APPROVED", comment: "Recepción validada para demostración" } });
}

async function completeDemoTransformation(input: { companyId: string; userId: string; warehouseId: string; recipeVersionId: string; number: string; outputQuantity: number; wasteQuantity: number }) {
  const version = await prisma.recipeVersion.findUniqueOrThrow({
    where: { id: input.recipeVersionId },
    include: { recipe: { include: { outputItem: true } }, ingredients: true },
  });
  if (!version.recipe.outputItem) throw new Error("La receta demo no tiene un insumo resultante.");
  const plannedOutputQuantity = input.outputQuantity + input.wasteQuantity;
  const factor = plannedOutputQuantity / numeric(version.yieldQuantity);
  const materials = version.ingredients.map((ingredient) => ({ itemId: ingredient.itemId, plannedQuantity: numeric(ingredient.quantity) * factor }));
  const transformation = await prisma.inventoryTransformation.create({ data: {
    companyId: input.companyId,
    warehouseId: input.warehouseId,
    recipeVersionId: version.id,
    number: input.number,
    status: "DRAFT",
    plannedOutputQuantity,
    notes: "Elaboración demo de un compuesto intermedio mediante Recetas",
    createdById: input.userId,
    materials: { create: materials },
  }, include: { materials: true } });

  let totalCost = 0;
  for (const material of transformation.materials) {
    const balance = await prisma.stockBalance.findFirstOrThrow({ where: { warehouseId: input.warehouseId, itemId: material.itemId, lotId: null } });
    const quantity = numeric(material.plannedQuantity);
    const unitCost = numeric(balance.averageUnitCost);
    totalCost += quantity * unitCost;
    await postOutgoing({ companyId: input.companyId, userId: input.userId, warehouseId: input.warehouseId, itemId: material.itemId, quantity, type: "TRANSFORMATION_CONSUMPTION", referenceType: "INVENTORY_TRANSFORMATION", referenceId: transformation.id, occurredAt: relativeDate(-9, 8) });
    await prisma.inventoryTransformationMaterial.update({ where: { id: material.id }, data: { consumedQuantity: quantity, unitCost } });
  }
  await prisma.inventoryTransformation.update({ where: { id: transformation.id }, data: { status: "IN_PROGRESS", startedAt: relativeDate(-9, 8) } });
  await postIncoming({ companyId: input.companyId, userId: input.userId, warehouseId: input.warehouseId, itemId: version.recipe.outputItem.id, quantity: input.outputQuantity, unitCost: totalCost / input.outputQuantity, type: "TRANSFORMATION_OUTPUT", referenceType: "INVENTORY_TRANSFORMATION", referenceId: transformation.id, occurredAt: relativeDate(-9, 12) });
  await prisma.inventoryTransformation.update({ where: { id: transformation.id }, data: { status: "COMPLETED", actualOutputQuantity: input.outputQuantity, actualWasteQuantity: input.wasteQuantity, completedAt: relativeDate(-9, 12) } });
  return transformation;
}

type DemoProductionInput = {
  companyId: string;
  userId: string;
  number: string;
  warehouseId: string;
  recipeVersionId: string;
  secondaryRecipeVersionId?: string;
  customerBrandId?: string;
  salesOrderIds?: string[];
  materialItemId?: string;
  machineId: string;
  priority: 1 | 2 | 3;
  plannedAt: Date;
  operatorName: string;
  processType: "PRENSA" | "INYECTORA" | "AMBOS" | "NINGUNO";
  modelLogo: string;
  brandColor: string;
  pressNumber?: string;
  pressLoad?: string;
  injectorNumber?: string;
  curve?: string;
  sizeProgram: { productVariantId: string; requestedPairs: number }[];
  productionTurns?: { date: string; quantities: { productVariantId: string; quantity: number }[]; observations?: string }[];
  components?: { itemId: string; componentType: "CERCO_VIRA" | "INSERTO_PUNTA" | "INSERTO_TALON" | "OTRO"; quantity: number; colorDetail?: string }[];
};

async function createDemoProduction(input: DemoProductionInput) {
  const [version, secondaryVersion, machine, materialItem, variants] = await Promise.all([
    prisma.recipeVersion.findUniqueOrThrow({ where: { id: input.recipeVersionId }, include: { ingredients: true } }),
    input.secondaryRecipeVersionId ? prisma.recipeVersion.findUniqueOrThrow({ where: { id: input.secondaryRecipeVersionId }, include: { ingredients: true } }) : null,
    prisma.machine.findUniqueOrThrow({ where: { id: input.machineId } }),
    input.materialItemId ? prisma.inventoryItem.findUniqueOrThrow({ where: { id: input.materialItemId } }) : null,
    prisma.productVariant.findMany({
      where: { id: { in: input.sizeProgram.map((item) => item.productVariantId) } },
      include: { product: true, size: true, color: true, secondaryColor: true },
    }),
  ]);
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const normalizedProgram = input.sizeProgram.map((entry) => {
    const variant = variantById.get(entry.productVariantId);
    if (!variant) throw new Error(`Variante demo inválida: ${entry.productVariantId}.`);
    return {
      ...entry,
      sku: variant.sku,
      size: variant.size.name,
      color: variant.secondaryColor ? `${variant.color.name} / ${variant.secondaryColor.name}` : variant.color.name,
    };
  });
  const normalizedTurns = (input.productionTurns ?? []).map((turn) => ({
    ...turn,
    quantities: turn.quantities.map((entry) => {
      const variant = variantById.get(entry.productVariantId);
      if (!variant) throw new Error(`Variante demo inválida: ${entry.productVariantId}.`);
      return { ...entry, sku: variant.sku, size: variant.size.name };
    }),
  }));
  const plannedQuantity = normalizedProgram.reduce((sum, item) => sum + item.requestedPairs, 0);
  const recipeRuns = plannedQuantity / numeric(version.yieldQuantity);
  const secondaryRecipeRuns = secondaryVersion ? plannedQuantity / numeric(secondaryVersion.yieldQuantity) : null;
  const plannedMaterials = new Map<string, number>();
  const addMaterial = (itemId: string, quantity: number) => plannedMaterials.set(itemId, (plannedMaterials.get(itemId) ?? 0) + quantity);
  for (const ingredient of version.ingredients) addMaterial(ingredient.itemId, numeric(ingredient.quantity) * recipeRuns);
  if (secondaryVersion && secondaryRecipeRuns) for (const ingredient of secondaryVersion.ingredients) addMaterial(ingredient.itemId, numeric(ingredient.quantity) * secondaryRecipeRuns);
  for (const component of input.components ?? []) addMaterial(component.itemId, component.quantity);
  const primaryVariant = variantById.get(normalizedProgram[0].productVariantId)!;
  const order = await prisma.productionOrder.create({ data: {
    companyId: input.companyId,
    warehouseId: input.warehouseId,
    productVariantId: primaryVariant.id,
    recipeVersionId: input.recipeVersionId,
    secondaryRecipeVersionId: input.secondaryRecipeVersionId,
    customerBrandId: input.customerBrandId,
    materialItemId: input.materialItemId,
    machineId: input.machineId,
    number: input.number,
    recipeRuns,
    secondaryRecipeRuns,
    plannedQuantity,
    priority: input.priority,
    plannedAt: input.plannedAt,
    machineEquipment: `${machine.code} · ${machine.name}`,
    operatorName: input.operatorName,
    modelLogo: input.modelLogo,
    materialLoad: materialItem ? `${materialItem.code} · ${materialItem.name}` : null,
    seriesLot: normalizedProgram.map((item) => item.size).join(", "),
    processType: input.processType,
    mold: primaryVariant.product.matrixCode,
    brandColor: input.brandColor,
    pressNumber: input.pressNumber,
    pressLoad: input.pressLoad,
    injectorNumber: input.injectorNumber,
    curve: input.curve,
    sizeProgram: normalizedProgram,
    dailyProduction: [],
    productionTurns: normalizedTurns,
    salesOrders: input.salesOrderIds?.length ? { create: input.salesOrderIds.map((salesOrderId) => ({ salesOrderId })) } : undefined,
    materials: { create: Array.from(plannedMaterials, ([itemId, plannedQuantity]) => ({ itemId, plannedQuantity })) },
    components: { create: (input.components ?? []).map((component) => ({ itemId: component.itemId, componentType: component.componentType, quantity: component.quantity, colorDetail: component.colorDetail })) },
  } });
  if (input.salesOrderIds?.length) await prisma.salesOrderLine.updateMany({ where: { salesOrderId: { in: input.salesOrderIds }, productVariantId: { in: normalizedProgram.map((item) => item.productVariantId) } }, data: { productionOrderId: order.id } });
  return order;
}

async function releaseDemoProduction(companyId: string, orderId: string) {
  const order = await prisma.productionOrder.findFirstOrThrow({ where: { id: orderId, companyId }, include: { materials: true, salesOrders: { select: { salesOrderId: true } } } });
  for (const material of order.materials) await reserveStock({ warehouseId: order.warehouseId, itemId: material.itemId, quantity: numeric(material.plannedQuantity), referenceType: "PRODUCTION_ORDER", referenceId: order.id });
  await prisma.productionOrder.update({ where: { id: order.id }, data: { status: "RELEASED" } });
}

async function startDemoProduction(companyId: string, orderId: string, userId: string, startedAt = relativeDate(-1)) {
  const order = await prisma.productionOrder.findFirstOrThrow({ where: { id: orderId, companyId }, include: { materials: true, salesOrders: { select: { salesOrderId: true } } } });
  for (const material of order.materials) {
    const quantity = numeric(material.plannedQuantity);
    await postOutgoing({ companyId, userId, warehouseId: order.warehouseId, itemId: material.itemId, quantity, reservedQuantity: quantity, type: "PRODUCTION_CONSUMPTION", referenceType: "PRODUCTION_ORDER", referenceId: order.id, occurredAt: startedAt });
    await prisma.productionMaterial.update({ where: { id: material.id }, data: { consumedQuantity: quantity } });
  }
  await prisma.stockReservation.updateMany({ where: { referenceType: "PRODUCTION_ORDER", referenceId: order.id, active: true }, data: { active: false } });
  await prisma.productionOrder.update({ where: { id: order.id }, data: { status: "IN_PROGRESS", startedAt } });
  if (order.salesOrders.length) await prisma.salesOrder.updateMany({ where: { id: { in: order.salesOrders.map((link) => link.salesOrderId) } }, data: { status: "IN_PRODUCTION" } });
}

async function completeDemoProduction(companyId: string, orderId: string, userId: string, outputs: { productVariantId: string; quantity: number }[], completedAt = relativeDate(-10)) {
  const order = await prisma.productionOrder.findFirstOrThrow({ where: { id: orderId, companyId }, include: { materials: true, salesOrders: { select: { salesOrderId: true } } } });
  const consumed = await prisma.stockMovement.aggregate({ where: { referenceType: "PRODUCTION_ORDER", referenceId: order.id, type: "PRODUCTION_CONSUMPTION" }, _sum: { movementValue: true } });
  const totalCost = Math.abs(numeric(consumed._sum.movementValue ?? 0));
  const producedQuantity = outputs.reduce((sum, output) => sum + output.quantity, 0);
  const variants = await prisma.productVariant.findMany({ where: { id: { in: outputs.map((output) => output.productVariantId) } } });
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  for (const output of outputs) {
    const variant = variantById.get(output.productVariantId);
    if (!variant) throw new Error(`Salida demo inválida: ${output.productVariantId}.`);
    await postIncoming({ companyId, userId, warehouseId: order.warehouseId, itemId: variant.inventoryItemId, quantity: output.quantity, unitCost: totalCost / producedQuantity, type: "PRODUCTION_OUTPUT", referenceType: "PRODUCTION_ORDER", referenceId: order.id, occurredAt: completedAt });
  }
  const sizeProgram = Array.isArray(order.sizeProgram) ? order.sizeProgram.map((item) => {
    if (!item || typeof item !== "object" || !("productVariantId" in item)) return item;
    const variantId = String(item.productVariantId);
    return { ...item, producedPairs: outputs.find((output) => output.productVariantId === variantId)?.quantity ?? 0 };
  }) : [];
  for (const [index, material] of order.materials.entries()) {
    const actualWasteQuantity = index < 3 ? Number((numeric(material.consumedQuantity) * (0.012 + index * 0.004)).toFixed(3)) : 0;
    await prisma.productionMaterial.update({ where: { id: material.id }, data: { actualWasteQuantity } });
  }
  await prisma.productionOrder.update({ where: { id: order.id }, data: { status: "COMPLETED", producedQuantity, sizeProgram, completedAt } });
  for (const link of order.salesOrders) {
    const pendingLines = await prisma.salesOrderLine.count({ where: { salesOrderId: link.salesOrderId, OR: [{ productionOrderId: null }, { productionOrder: { status: { not: "COMPLETED" } } }] } });
    if (pendingLines === 0) await prisma.salesOrder.update({ where: { id: link.salesOrderId }, data: { status: "READY" } });
  }
}

type DemoSalesOrderInput = { companyId: string; number: string; customerId: string; customerBrandId?: string; requestedAt: Date; promisedAt: Date; notes: string; lines: { productVariantId: string; fenceItemId?: string; toeInsertItemId?: string; heelInsertItemId?: string; quantity: number; unitPrice: number }[] };

async function createDemoSalesOrder(input: DemoSalesOrderInput) {
  return prisma.salesOrder.create({ data: { companyId: input.companyId, customerId: input.customerId, customerBrandId: input.customerBrandId, number: input.number, requestedAt: input.requestedAt, promisedAt: input.promisedAt, notes: input.notes, lines: { create: input.lines } } });
}

async function confirmDemoSalesOrder(companyId: string, orderId: string, warehouseId: string) {
  const order = await prisma.salesOrder.findFirstOrThrow({ where: { id: orderId, companyId }, include: { lines: { include: { productVariant: true } } } });
  for (const line of order.lines) await reserveStock({ warehouseId, itemId: line.productVariant.inventoryItemId, quantity: numeric(line.quantity), referenceType: "SALES_ORDER", referenceId: order.id });
  await prisma.salesOrder.update({ where: { id: order.id }, data: { status: "CONFIRMED" } });
}

async function dispatchDemoSalesOrder(companyId: string, orderId: string, userId: string) {
  const order = await prisma.salesOrder.findFirstOrThrow({ where: { id: orderId, companyId }, include: { lines: { include: { productVariant: true } }, pickPackOrder: { include: { lines: true } } } });
  if (!order.pickPackOrder) throw new Error("El pedido demo no tiene Pick & Pack.");
  const packedByLine = new Map(order.pickPackOrder.lines.map((line) => [line.salesOrderLineId, numeric(line.packedQuantity)]));
  for (const line of order.lines) await postOutgoing({ companyId, userId, warehouseId: order.pickPackOrder.warehouseId, itemId: line.productVariant.inventoryItemId, quantity: packedByLine.get(line.id) ?? 0, reservedQuantity: numeric(line.quantity), type: "SALES_DISPATCH", referenceType: "SALES_ORDER", referenceId: order.id, occurredAt: relativeDate(-2) });
  await prisma.stockReservation.updateMany({ where: { referenceType: "SALES_ORDER", referenceId: order.id, active: true }, data: { active: false } });
  await prisma.pickPackOrder.update({ where: { id: order.pickPackOrder.id }, data: { status: "DISPATCHED", dispatchedAt: relativeDate(-2) } });
  await prisma.salesOrder.update({ where: { id: order.id }, data: { status: "DISPATCHED" } });
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");
  const removed = await removeDemoCompany();

  if (cleanupOnly) {
    console.log(removed ? "Datos temporales de demostración eliminados." : "No había datos temporales de demostración.");
    return;
  }

  const usernameConflict = await prisma.user.findUnique({ where: { username: DEMO_USERNAME } });
  if (usernameConflict) throw new Error(`El usuario ${DEMO_USERNAME} ya pertenece a otra empresa. Define DEMO_USERNAME con otro valor.`);

  const company = await prisma.company.create({ data: { name: DEMO_COMPANY_NAME, taxId: DEMO_COMPANY_TAX_ID } });

  const units = await Promise.all([
    prisma.unitOfMeasure.create({ data: { companyId: company.id, code: "KG", name: "Kilogramo", symbol: "kg", decimalPlaces: 3 } }),
    prisma.unitOfMeasure.create({ data: { companyId: company.id, code: "L", name: "Litro", symbol: "L", decimalPlaces: 3 } }),
    prisma.unitOfMeasure.create({ data: { companyId: company.id, code: "M", name: "Metro", symbol: "m", decimalPlaces: 2 } }),
    prisma.unitOfMeasure.create({ data: { companyId: company.id, code: "UND", name: "Unidad", symbol: "und", decimalPlaces: 0 } }),
    prisma.unitOfMeasure.create({ data: { companyId: company.id, code: "PAR", name: "Par", symbol: "par", decimalPlaces: 0 } }),
  ]);
  const unitByCode = new Map(units.map((unit) => [unit.code, unit]));
  const currencies = await Promise.all([
    prisma.currency.create({ data: { companyId: company.id, code: "PEN", name: "Sol peruano", symbol: "S/", isBase: true } }),
    prisma.currency.create({ data: { companyId: company.id, code: "USD", name: "Dólar estadounidense", symbol: "$" } }),
  ]);
  const pen = currencies.find((currency) => currency.code === "PEN")!;
  const [warehouse, chemicalWarehouse, finishedWarehouse, wasteWarehouse] = await Promise.all([
    prisma.warehouse.create({ data: { companyId: company.id, code: "PRINCIPAL", name: "Materias primas", description: "Recepción, polímeros y materiales de consumo frecuente", layoutOrder: 0, layoutWidth: 2, layoutColor: "#1677ff" } }),
    prisma.warehouse.create({ data: { companyId: company.id, code: "QUIMICOS", name: "Aditivos y químicos", description: "Pigmentos, cargas y aditivos con control separado", layoutOrder: 1, layoutWidth: 1, layoutColor: "#d97706" } }),
    prisma.warehouse.create({ data: { companyId: company.id, code: "TERMINADOS", name: "Productos terminados", description: "Suelas terminadas listas para preparación y despacho", layoutOrder: 2, layoutWidth: 2, layoutColor: "#059669" } }),
    prisma.warehouse.create({ data: { companyId: company.id, code: "MERMAS", name: "Mermas recuperables", description: "Coladas y molidos pesados para posible reutilización", layoutOrder: 3, layoutWidth: 1, layoutColor: "#dc2626" } }),
  ]);

  await prisma.permission.createMany({ data: permissionCodes.map((code) => { const [module, action] = code.split("."); return { companyId: company.id, code, module, action }; }) });
  const permissions = await prisma.permission.findMany({ where: { companyId: company.id } });
  const superadminRole = await prisma.role.create({ data: { companyId: company.id, code: "SUPERADMIN", name: "Superadministrador", description: "Acceso total para la presentación", isSystem: true } });
  const adminRole = await prisma.role.create({ data: { companyId: company.id, code: "ADMIN", name: "Administrador", description: "Administración operativa", isSystem: true } });
  const operatorRole = await prisma.role.create({ data: { companyId: company.id, code: "OPERADOR", name: "Operador de planta", description: "Producción, almacén y preparación" } });
  await prisma.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId: superadminRole.id, permissionId: permission.id })) });
  await prisma.rolePermission.createMany({ data: permissions.filter((permission) => !permission.code.startsWith("users.") && !permission.code.startsWith("roles.") && !permission.code.startsWith("sessions.") && !permission.code.startsWith("audit.")).map((permission) => ({ roleId: adminRole.id, permissionId: permission.id })) });
  await prisma.rolePermission.createMany({ data: permissions.filter((permission) => ["dashboard", "inventory", "production", "machinery", "pick_pack", "calendar"].includes(permission.module)).map((permission) => ({ roleId: operatorRole.id, permissionId: permission.id })) });

  const passwordHash = await hash(DEMO_PASSWORD);
  const demoUser = await prisma.user.create({ data: { companyId: company.id, username: DEMO_USERNAME, email: `${DEMO_USERNAME}@demo.lkinnovacion`, passwordHash, mustChangePassword: false, name: "Gerencia Demo", status: "ACTIVE" } });
  const adminUser = await prisma.user.create({ data: { companyId: company.id, username: "demo.admin", email: "admin@demo.lkinnovacion", passwordHash, mustChangePassword: false, name: "Lucía Ccama", status: "ACTIVE" } });
  const operatorUser = await prisma.user.create({ data: { companyId: company.id, username: "demo.operario", email: "operario@demo.lkinnovacion", passwordHash, mustChangePassword: false, name: "Carlos Rojas", status: "ACTIVE" } });
  await prisma.userRole.createMany({ data: [
    { userId: demoUser.id, roleId: superadminRole.id },
    { userId: adminUser.id, roleId: adminRole.id },
    { userId: operatorUser.id, roleId: operatorRole.id },
  ] });
  await prisma.session.createMany({ data: [
    { userId: operatorUser.id, tokenHash: `demo-active-${company.id}`, ipAddress: "192.168.1.48", userAgent: "Chrome · Tablet de planta", createdAt: relativeHours(-2), lastSeenAt: relativeHours(-0.1), expiresAt: relativeHours(6) },
    { userId: adminUser.id, tokenHash: `demo-ended-${company.id}`, ipAddress: "192.168.1.21", userAgent: "Edge · Equipo administrativo", createdAt: relativeDate(-3, 8), lastSeenAt: relativeDate(-3, 14), expiresAt: relativeDate(-3, 16), endedAt: relativeDate(-3, 14), endReason: "LOGOUT" },
  ] });

  const businessYear = new Date().getFullYear();
  const [supplierPolymers, supplierRubber, supplierChemicals] = await Promise.all([
    prisma.supplier.create({ data: { companyId: company.id, code: "PROV-000100", name: "Polímeros Andinos SAC", taxId: "20100000011", fiscalAddress: "Av. Industrial 245, Ate", department: "Lima", province: "Lima", district: "Ate", email: "ventas@polimeros-demo.pe", phone: "+51 999 100 101" } }),
    prisma.supplier.create({ data: { companyId: company.id, code: "PROV-000101", name: "Cauchos Técnicos del Pacífico EIRL", taxId: "20100000022", fiscalAddress: "Calle Los Cauchos 180, Callao", department: "Callao", province: "Callao", district: "Callao", email: "pedidos@cauchostecnicos-demo.pe", phone: "+51 999 100 202" } }),
    prisma.supplier.create({ data: { companyId: company.id, code: "PROV-000102", name: "Químicos Industriales Lima SAC", taxId: "20100000033", fiscalAddress: "Jr. Química 810, San Luis", department: "Lima", province: "Lima", district: "San Luis", email: "comercial@quimicos-demo.pe", phone: "+51 999 100 303" } }),
  ]);
  const [customerRetail, customerStore, customerCorporate] = await Promise.all([
    prisma.customer.create({ data: { companyId: company.id, code: "CLI-000100", name: "Calzados Centro SAC", taxId: "20500000011", fiscalAddress: "Av. Gamarra 540, La Victoria", department: "Lima", province: "Lima", district: "La Victoria", email: "compras@calzadoscentro-demo.pe", phone: "+51 988 200 101" } }),
    prisma.customer.create({ data: { companyId: company.id, code: "CLI-000101", name: "Tiendas Paso Firme", taxId: "20500000022", fiscalAddress: "Av. Grau 1120, Trujillo", department: "La Libertad", province: "Trujillo", district: "Trujillo", email: "abastecimiento@pasofirme-demo.pe", phone: "+51 988 200 202" } }),
    prisma.customer.create({ data: { companyId: company.id, code: "CLI-000102", name: "Servicios Industriales Sur", taxId: "20500000033", fiscalAddress: "Parque Industrial Río Seco, Cerro Colorado", department: "Arequipa", province: "Arequipa", district: "Cerro Colorado", email: "logistica@industrialessur-demo.pe", phone: "+51 988 200 303" } }),
  ]);
  const [retailBrand, storeBrand, corporateBrand] = await Promise.all([
    prisma.customerBrand.create({ data: { customerId: customerRetail.id, name: "Centro Urbano" } }),
    prisma.customerBrand.create({ data: { customerId: customerStore.id, name: "Paso Firme" } }),
    prisma.customerBrand.create({ data: { customerId: customerCorporate.id, name: "SegurStep" } }),
  ]);
  void retailBrand;
  void corporateBrand;

  const materialDefinitions: { key: string; code: string; name: string; type: "RAW_MATERIAL" | "COMPONENT" | "WASTE"; componentMaterial?: "PVC" | "TR" | "PU" | "EVA"; unit: string; minimumStock: number; abbreviation?: string; supplierProductCode?: string; referenceNetPrice?: number; referenceTaxRate?: number }[] = [
    { key: "DEMO-MP-PVC", code: "MP-000001", name: "PVC", type: "RAW_MATERIAL", unit: "KG", minimumStock: 120, abbreviation: "PVC", supplierProductCode: "PVC-450S", referenceNetPrice: 7.2, referenceTaxRate: 18 },
    { key: "DEMO-MP-EXP", code: "MP-000002", name: "PVC Expanso", type: "RAW_MATERIAL", unit: "KG", minimumStock: 60, abbreviation: "EXP" },
    { key: "DEMO-MP-TR", code: "MP-000003", name: "Termoplástico TR", type: "RAW_MATERIAL", unit: "KG", minimumStock: 70, abbreviation: "TR", supplierProductCode: "TR-220", referenceNetPrice: 10.8, referenceTaxRate: 18 },
    { key: "DEMO-MP-CAU", code: "MP-000004", name: "Caucho", type: "RAW_MATERIAL", unit: "KG", minimumStock: 90, abbreviation: "RB", supplierProductCode: "CAU-150", referenceNetPrice: 8.4, referenceTaxRate: 18 },
    { key: "DEMO-MP-PU", code: "MP-000005", name: "Poliuretano", type: "RAW_MATERIAL", unit: "KG", minimumStock: 30, abbreviation: "PU" },
    { key: "DEMO-MP-COL-TR", code: "MER-000001", name: "Colada TR", type: "WASTE", unit: "KG", minimumStock: 0 },
    { key: "DEMO-MP-COL-EXP", code: "MER-000002", name: "Colada EXP", type: "WASTE", unit: "KG", minimumStock: 0 },
    { key: "DEMO-MP-COL-RB", code: "MER-000003", name: "Colada RB", type: "WASTE", unit: "KG", minimumStock: 0 },
    { key: "DEMO-MP-MOL-EXP", code: "MER-000004", name: "Molido EXP", type: "WASTE", unit: "KG", minimumStock: 0 },
    { key: "DEMO-MP-MOL-TR", code: "MER-000005", name: "Molido TR", type: "WASTE", unit: "KG", minimumStock: 0 },
    { key: "DEMO-MP-AL", code: "MP-000006", name: "Aluminio", type: "RAW_MATERIAL", unit: "KG", minimumStock: 0, abbreviation: "AL" },
    { key: "DEMO-MP-CG", code: "MP-000007", name: "Caucho Gel", type: "RAW_MATERIAL", unit: "KG", minimumStock: 0, abbreviation: "CG" },
    { key: "DEMO-MP-EVA", code: "MP-000008", name: "EVA", type: "RAW_MATERIAL", unit: "KG", minimumStock: 60, abbreviation: "EVA" },
    { key: "DEMO-MP-EST", code: "MP-000009", name: "Ácido esteárico", type: "RAW_MATERIAL", unit: "KG", minimumStock: 15 },
    { key: "DEMO-MP-ZINC", code: "MP-000010", name: "Óxido de zinc", type: "RAW_MATERIAL", unit: "KG", minimumStock: 20 },
    { key: "DEMO-MP-PIG", code: "MP-000011", name: "Pigmento negro", type: "RAW_MATERIAL", unit: "KG", minimumStock: 8 },
    { key: "DEMO-MP-CACO3", code: "MP-000012", name: "Carbonato de calcio", type: "RAW_MATERIAL", unit: "KG", minimumStock: 50 },
    { key: "DEMO-MP-AZU", code: "MP-000013", name: "Azufre industrial", type: "RAW_MATERIAL", unit: "KG", minimumStock: 10 },
    { key: "DEMO-MP-DESM", code: "MP-000014", name: "Desmoldante para suelas", type: "RAW_MATERIAL", unit: "L", minimumStock: 12 },
    { key: "DEMO-MP-PIG-ROJ", code: "MP-000015", name: "Pigmento rojo", type: "RAW_MATERIAL", unit: "KG", minimumStock: 6 },
    { key: "DEMO-MP-VIRA", code: "COMP-000001", name: "Cerco / vira negra", type: "COMPONENT", componentMaterial: "PVC", unit: "M", minimumStock: 40 },
    { key: "DEMO-MP-INS-TAL", code: "COMP-000002", name: "Inserto de talón", type: "COMPONENT", componentMaterial: "TR", unit: "UND", minimumStock: 50 },
    { key: "DEMO-MP-INS-PUN", code: "COMP-000003", name: "Inserto de punta", type: "COMPONENT", componentMaterial: "PU", unit: "UND", minimumStock: 50 },
  ];
  const chemicalMaterialKeys = new Set(["DEMO-MP-AL", "DEMO-MP-EST", "DEMO-MP-ZINC", "DEMO-MP-PIG", "DEMO-MP-CACO3", "DEMO-MP-AZU", "DEMO-MP-DESM", "DEMO-MP-PIG-ROJ"]);
  const materials = await Promise.all(materialDefinitions.map((item) => {
    const supplierId = chemicalMaterialKeys.has(item.key)
      ? supplierChemicals.id
      : item.type === "WASTE" || ["DEMO-MP-CAU", "DEMO-MP-CG", "DEMO-MP-VIRA", "DEMO-MP-INS-TAL", "DEMO-MP-INS-PUN"].includes(item.key)
        ? supplierRubber.id
        : supplierPolymers.id;
    const defaultWarehouseId = item.type === "WASTE" ? wasteWarehouse.id : chemicalMaterialKeys.has(item.key) ? chemicalWarehouse.id : warehouse.id;
    return prisma.inventoryItem.create({ data: { companyId: company.id, code: item.code, abbreviation: item.abbreviation, name: item.name, type: item.type, componentMaterial: item.componentMaterial ?? null, supplierId, currencyId: pen.id, unitId: unitByCode.get(item.unit)!.id, defaultWarehouseId, minimumStock: item.minimumStock, lotTrackingMode: "NONE", supplierProductCode: item.supplierProductCode ?? null, referenceNetPrice: item.referenceNetPrice ?? null, referenceTaxRate: item.referenceTaxRate ?? null } });
  }));
  const materialByCode = new Map(materials.map((item, index) => [materialDefinitions[index].key, item]));
  const intermediateCompound = await prisma.inventoryItem.create({ data: { companyId: company.id, code: "IE-000001", abbreviation: "CM-N", name: "Compuesto maestro negro PVC/TR", type: "INTERMEDIATE", unitId: unitByCode.get("KG")!.id, defaultWarehouseId: warehouse.id, minimumStock: 8, lotTrackingMode: "NONE" } });

  const [size38, size39, size40, size41, size42] = await Promise.all([
    prisma.size.create({ data: { companyId: company.id, code: "C38", name: "38", group: "MEN", numericValue: 38, sortOrder: 4038 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C39", name: "39", group: "MEN", numericValue: 39, sortOrder: 4039 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C40", name: "40", group: "MEN", numericValue: 40, sortOrder: 4040 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C41", name: "41", group: "MEN", numericValue: 41, sortOrder: 4041 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C42", name: "42", group: "MEN", numericValue: 42, sortOrder: 4042 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C43", name: "43", group: "MEN", numericValue: 43, sortOrder: 4043 } }),
    prisma.size.create({ data: { companyId: company.id, code: "C44", name: "44", group: "MEN", numericValue: 44, sortOrder: 4044 } }),
    prisma.size.create({ data: { companyId: company.id, code: "J33", name: "33", group: "YOUTH", numericValue: 33, sortOrder: 2033 } }),
    prisma.size.create({ data: { companyId: company.id, code: "J38", name: "38", group: "YOUTH", numericValue: 38, sortOrder: 2038 } }),
  ]);
  await prisma.size.createMany({
    data: Array.from({ length: 7 }, (_, index) => {
      const numericValue = 20 + index;
      return { companyId: company.id, group: "BABY", code: `B${numericValue}`, name: String(numericValue), numericValue, sortOrder: numericValue };
    }),
  });
  await prisma.plantType.createMany({
    data: defaultPlantTypes.map((name) => ({ companyId: company.id, name, normalizedName: name })),
    skipDuplicates: true,
  });
  const [black, white, red] = await Promise.all([
    prisma.color.create({ data: { companyId: company.id, code: "NEG", name: "Negro", hex: "#111827" } }),
    prisma.color.create({ data: { companyId: company.id, code: "BLA", name: "Blanco", hex: "#F8FAFC" } }),
    prisma.color.create({ data: { companyId: company.id, code: "ROJ", name: "Rojo", hex: "#B91C1C" } }),
  ]);
  const urbanSoleProduct = await prisma.product.create({ data: { companyId: company.id, code: `PROD-${businessYear}-000001`, matrixCode: "I0034", name: "Suela Urbana Flex", description: "Suela flexible de PVC/TR para calzado urbano, disponible en versión monocolor y bicolor", material: "PVC", sizeGroup: "MEN" } });
  const industrialSoleProduct = await prisma.product.create({ data: { companyId: company.id, code: `PROD-${businessYear}-000002`, matrixCode: "I0042", name: "Suela Industrial Grip", description: "Suela antideslizante reforzada para calzado industrial", material: "TR", sizeGroup: "MEN" } });
  const productMaterialById = new Map<string, "PVC" | "TR">([[urbanSoleProduct.id, "PVC"], [industrialSoleProduct.id, "TR"]]);

  async function createVariant(productId: string, sizeId: string, colorId: string, sku: string, itemName: string, secondaryColorId?: string) {
    const inventoryItem = await prisma.inventoryItem.create({ data: { companyId: company.id, code: sku, name: itemName, type: "FINISHED_PRODUCT", componentMaterial: productMaterialById.get(productId), unitId: unitByCode.get("PAR")!.id, defaultWarehouseId: finishedWarehouse.id, minimumStock: 6, lotTrackingMode: "NONE" } });
    return prisma.productVariant.create({ data: { productId, sizeId, colorId, secondaryColorId, inventoryItemId: inventoryItem.id, sku } });
  }

  const urban38Black = await createVariant(urbanSoleProduct.id, size38.id, black.id, "I0034-NEG-C38", "Suela Urbana Flex · Caballero 38 · Negro");
  const urban39Black = await createVariant(urbanSoleProduct.id, size39.id, black.id, "I0034-NEG-C39", "Suela Urbana Flex · Caballero 39 · Negro");
  const urban40Black = await createVariant(urbanSoleProduct.id, size40.id, black.id, "I0034-NEG-C40", "Suela Urbana Flex · Caballero 40 · Negro");
  const urban38Bicolor = await createVariant(urbanSoleProduct.id, size38.id, black.id, "I0034-NEG-ROJ-C38", "Suela Urbana Flex · Caballero 38 · Negro / Rojo", red.id);
  const urban39Bicolor = await createVariant(urbanSoleProduct.id, size39.id, black.id, "I0034-NEG-ROJ-C39", "Suela Urbana Flex · Caballero 39 · Negro / Rojo", red.id);
  const urban40Bicolor = await createVariant(urbanSoleProduct.id, size40.id, black.id, "I0034-NEG-ROJ-C40", "Suela Urbana Flex · Caballero 40 · Negro / Rojo", red.id);
  const industrial41Black = await createVariant(industrialSoleProduct.id, size41.id, black.id, "I0042-NEG-C41", "Suela Industrial Grip · Caballero 41 · Negro");
  const industrial42Black = await createVariant(industrialSoleProduct.id, size42.id, black.id, "I0042-NEG-C42", "Suela Industrial Grip · Caballero 42 · Negro");
  void white;

  const urbanRecipe = await prisma.recipe.create({ data: { companyId: company.id, productId: urbanSoleProduct.id, code: "REC-000001", name: "Formulación C1 negra · Urbana Flex", status: "ACTIVE", versions: { create: { version: 1, yieldQuantity: 24, isActive: true, notes: "Rendimiento manual: 24 pares por carga de color principal C1", ingredients: { create: [
    { itemId: materialByCode.get("DEMO-MP-PVC")!.id, quantity: 12 },
    { itemId: materialByCode.get("DEMO-MP-TR")!.id, quantity: 8 },
    { itemId: materialByCode.get("DEMO-MP-CAU")!.id, quantity: 5 },
    { itemId: materialByCode.get("DEMO-MP-PU")!.id, quantity: 3 },
    { itemId: materialByCode.get("DEMO-MP-EST")!.id, quantity: 0.4 },
    { itemId: materialByCode.get("DEMO-MP-ZINC")!.id, quantity: 0.5 },
    { itemId: materialByCode.get("DEMO-MP-PIG")!.id, quantity: 0.6 },
    { itemId: materialByCode.get("DEMO-MP-CACO3")!.id, quantity: 4 },
    { itemId: materialByCode.get("DEMO-MP-DESM")!.id, quantity: 0.8 },
    { itemId: intermediateCompound.id, quantity: 4 },
  ] } } } }, include: { versions: true } });
  const urbanRedRecipe = await prisma.recipe.create({ data: { companyId: company.id, productId: urbanSoleProduct.id, code: "REC-000002", name: "Formulación C2 roja · Urbana Flex", status: "ACTIVE", versions: { create: { version: 1, yieldQuantity: 24, isActive: true, notes: "Rendimiento manual: 24 pares por carga de color secundario C2", ingredients: { create: [
    { itemId: materialByCode.get("DEMO-MP-PVC")!.id, quantity: 5 },
    { itemId: materialByCode.get("DEMO-MP-TR")!.id, quantity: 3 },
    { itemId: materialByCode.get("DEMO-MP-PIG-ROJ")!.id, quantity: 0.5 },
    { itemId: materialByCode.get("DEMO-MP-EST")!.id, quantity: 0.2 },
    { itemId: materialByCode.get("DEMO-MP-ZINC")!.id, quantity: 0.2 },
  ] } } } }, include: { versions: true } });
  const industrialRecipe = await prisma.recipe.create({ data: { companyId: company.id, productId: industrialSoleProduct.id, code: "REC-000003", name: "Formulación EVA/Caucho · Industrial Grip", status: "ACTIVE", versions: { create: { version: 1, yieldQuantity: 12, isActive: true, notes: "Rendimiento manual: 12 pares por carga", ingredients: { create: [
    { itemId: materialByCode.get("DEMO-MP-EVA")!.id, quantity: 15 },
    { itemId: materialByCode.get("DEMO-MP-CAU")!.id, quantity: 8 },
    { itemId: materialByCode.get("DEMO-MP-PU")!.id, quantity: 3 },
    { itemId: materialByCode.get("DEMO-MP-EST")!.id, quantity: 0.4 },
    { itemId: materialByCode.get("DEMO-MP-ZINC")!.id, quantity: 0.5 },
    { itemId: materialByCode.get("DEMO-MP-PIG")!.id, quantity: 0.5 },
    { itemId: materialByCode.get("DEMO-MP-AZU")!.id, quantity: 0.4 },
    { itemId: materialByCode.get("DEMO-MP-CACO3")!.id, quantity: 4 },
  ] } } } }, include: { versions: true } });
  const intermediateRecipe = await prisma.recipe.create({ data: { companyId: company.id, outputItemId: intermediateCompound.id, code: "REC-000004", name: "Compuesto maestro negro PVC/TR", status: "ACTIVE", versions: { create: { version: 1, yieldQuantity: 25, isActive: true, notes: "Rinde 25 kg de insumo elaborado para enviar a Almacén", ingredients: { create: [
    { itemId: materialByCode.get("DEMO-MP-PVC")!.id, quantity: 10 },
    { itemId: materialByCode.get("DEMO-MP-TR")!.id, quantity: 8 },
    { itemId: materialByCode.get("DEMO-MP-PIG")!.id, quantity: 1 },
    { itemId: materialByCode.get("DEMO-MP-CACO3")!.id, quantity: 5 },
    { itemId: materialByCode.get("DEMO-MP-EST")!.id, quantity: 1 },
  ] } } } }, include: { versions: true } });
  await prisma.productCostStructure.createMany({ data: [
    { companyId: company.id, recipeVersionId: urbanRecipe.versions[0].id, createdById: adminUser.id, laborTariff: 72, energyTariff: 28, waterTariff: 6, machineryCost: 35, notes: "Tarifas demo por una carga completa de 24 pares." },
    { companyId: company.id, recipeVersionId: urbanRedRecipe.versions[0].id, createdById: adminUser.id, laborTariff: 38, energyTariff: 16, waterTariff: 4, machineryCost: 20, notes: "Tarifas demo para la formulación secundaria." },
    { companyId: company.id, recipeVersionId: industrialRecipe.versions[0].id, createdById: adminUser.id, laborTariff: 64, energyTariff: 32, waterTariff: 8, machineryCost: 42, notes: "Tarifas demo por lote de 12 pares." },
    { companyId: company.id, recipeVersionId: intermediateRecipe.versions[0].id, createdById: adminUser.id, laborTariff: 45, energyTariff: 18, waterTariff: 5, machineryCost: 25, notes: "Tarifas demo por lote de 25 kg de insumo elaborado." },
  ] });

  const polymerLines = purchaseLineData([
    { itemId: materialByCode.get("DEMO-MP-PVC")!.id, presentationType: "SACO", presentationQty: 20, contentPerUnit: 20, pricePerBaseUnit: 7.2 },
    { itemId: materialByCode.get("DEMO-MP-TR")!.id, presentationType: "SACO", presentationQty: 10, contentPerUnit: 20, pricePerBaseUnit: 10.8 },
    { itemId: materialByCode.get("DEMO-MP-EVA")!.id, presentationType: "SACO", presentationQty: 10, contentPerUnit: 20, pricePerBaseUnit: 9.5 },
    { itemId: materialByCode.get("DEMO-MP-PU")!.id, presentationType: "CILINDRO", presentationQty: 5, contentPerUnit: 20, pricePerBaseUnit: 23 },
  ]);
  const rubberLines = purchaseLineData([
    { itemId: materialByCode.get("DEMO-MP-CAU")!.id, presentationType: "FARDO", presentationQty: 20, contentPerUnit: 15, pricePerBaseUnit: 8.4 },
    { itemId: materialByCode.get("DEMO-MP-VIRA")!.id, presentationType: "ROLLO", presentationQty: 10, contentPerUnit: 20, pricePerBaseUnit: 2.8 },
    { itemId: materialByCode.get("DEMO-MP-INS-TAL")!.id, presentationType: "CAJA", presentationQty: 4, contentPerUnit: 50, pricePerBaseUnit: 1.6 },
  ]);
  const chemicalLines = purchaseLineData([
    { itemId: materialByCode.get("DEMO-MP-EST")!.id, presentationType: "SACO", presentationQty: 3, contentPerUnit: 5, pricePerBaseUnit: 13 },
    { itemId: materialByCode.get("DEMO-MP-ZINC")!.id, presentationType: "SACO", presentationQty: 6, contentPerUnit: 3, pricePerBaseUnit: 18 },
    { itemId: materialByCode.get("DEMO-MP-PIG")!.id, presentationType: "BOLSA", presentationQty: 10, contentPerUnit: 2, pricePerBaseUnit: 28 },
    { itemId: materialByCode.get("DEMO-MP-CACO3")!.id, presentationType: "SACO", presentationQty: 10, contentPerUnit: 20, pricePerBaseUnit: 1.2 },
    { itemId: materialByCode.get("DEMO-MP-AZU")!.id, presentationType: "SACO", presentationQty: 6, contentPerUnit: 5, pricePerBaseUnit: 7.8 },
    { itemId: materialByCode.get("DEMO-MP-DESM")!.id, presentationType: "BIDÓN", presentationQty: 12, contentPerUnit: 5, pricePerBaseUnit: 15 },
    { itemId: materialByCode.get("DEMO-MP-PIG-ROJ")!.id, presentationType: "BOLSA", presentationQty: 8, contentPerUnit: 2, pricePerBaseUnit: 29 },
  ]);
  const polymerPurchase = await prisma.purchase.create({ data: { companyId: company.id, supplierId: supplierPolymers.id, warehouseId: warehouse.id, currencyId: pen.id, code: `CMP-${businessYear}-000001`, receptionDate: relativeDate(-18), documentNumber: "F001-001842", status: "PENDING", exchangeRate: 1, ...purchaseTotals(polymerLines), lines: { create: polymerLines } } });
  const rubberPurchase = await prisma.purchase.create({ data: { companyId: company.id, supplierId: supplierRubber.id, warehouseId: warehouse.id, currencyId: pen.id, code: `CMP-${businessYear}-000002`, receptionDate: relativeDate(-17), documentNumber: "F002-000431", status: "PENDING", exchangeRate: 1, ...purchaseTotals(rubberLines), lines: { create: rubberLines } } });
  const chemicalPurchase = await prisma.purchase.create({ data: { companyId: company.id, supplierId: supplierChemicals.id, warehouseId: warehouse.id, currencyId: pen.id, code: `CMP-${businessYear}-000003`, receptionDate: relativeDate(-16), documentNumber: "F003-000218", status: "PENDING", exchangeRate: 1, ...purchaseTotals(chemicalLines), lines: { create: chemicalLines } } });
  await approveDemoPurchase(company.id, polymerPurchase.id, demoUser.id);
  await approveDemoPurchase(company.id, rubberPurchase.id, demoUser.id);
  await approveDemoPurchase(company.id, chemicalPurchase.id, demoUser.id);

  const pendingLines = purchaseLineData([{ itemId: materialByCode.get("DEMO-MP-CAU")!.id, presentationType: "FARDO", presentationQty: 15, contentPerUnit: 20, pricePerBaseUnit: 8.6 }]);
  await prisma.purchase.create({ data: { companyId: company.id, supplierId: supplierRubber.id, warehouseId: warehouse.id, currencyId: pen.id, code: `CMP-${businessYear}-000004`, receptionDate: relativeDate(-2), documentNumber: "G001-000776", status: "PENDING", exchangeRate: 1, ...purchaseTotals(pendingLines), lines: { create: pendingLines } } });
  const rejectedLines = purchaseLineData([{ itemId: materialByCode.get("DEMO-MP-ZINC")!.id, presentationType: "SACO", presentationQty: 10, contentPerUnit: 3, pricePerBaseUnit: 17.5 }]);
  const rejectedPurchase = await prisma.purchase.create({ data: { companyId: company.id, supplierId: supplierChemicals.id, warehouseId: warehouse.id, currencyId: pen.id, code: `CMP-${businessYear}-000005`, receptionDate: relativeDate(-7), documentNumber: "G002-000119", status: "REJECTED", exchangeRate: 1, ...purchaseTotals(rejectedLines), lines: { create: rejectedLines } } });
  await prisma.purchaseApproval.create({ data: { purchaseId: rejectedPurchase.id, userId: adminUser.id, status: "REJECTED", comment: "Lote de óxido de zinc sin certificado de calidad" } });

  await completeDemoTransformation({
    companyId: company.id,
    userId: operatorUser.id,
    warehouseId: warehouse.id,
    recipeVersionId: intermediateRecipe.versions[0].id,
    number: `TRF-${businessYear}-000001`,
    outputQuantity: 24,
    wasteQuantity: 1,
  });

  const wasteOpeningLines = [
    { itemId: materialByCode.get("DEMO-MP-COL-TR")!.id, quantity: 18, unitCost: 0.8 },
    { itemId: materialByCode.get("DEMO-MP-COL-EXP")!.id, quantity: 9, unitCost: 0.7 },
    { itemId: materialByCode.get("DEMO-MP-COL-RB")!.id, quantity: 12, unitCost: 0.9 },
    { itemId: materialByCode.get("DEMO-MP-MOL-EXP")!.id, quantity: 22, unitCost: 1.1 },
    { itemId: materialByCode.get("DEMO-MP-MOL-TR")!.id, quantity: 15, unitCost: 1.2 },
  ];
  const wasteAdjustment = await prisma.inventoryAdjustment.create({ data: { companyId: company.id, warehouseId: warehouse.id, number: `AJ-${businessYear}-000001`, reason: "Pesaje inicial de mermas recuperables para demostración", status: "APPROVED", lines: { create: wasteOpeningLines } } });
  for (const line of wasteOpeningLines) await postIncoming({ companyId: company.id, userId: adminUser.id, warehouseId: warehouse.id, itemId: line.itemId, quantity: line.quantity, unitCost: line.unitCost, type: "ADJUSTMENT_IN", referenceType: "INVENTORY_ADJUSTMENT", referenceId: wasteAdjustment.id, occurredAt: relativeDate(-15) });

  const press = await prisma.machine.create({ data: { companyId: company.id, code: "MAQ-000001", name: "Prensa hidráulica 01", type: "PRESS", brand: "HidraMax", model: "HM-220", serialNumber: "PR-22001", location: "Planta 1", status: "ACTIVE", purchaseDate: relativeDate(-730), notes: "Equipo principal para suelas prensadas" } });
  const injector = await prisma.machine.create({ data: { companyId: company.id, code: "MAQ-000002", name: "Inyectora estática Tien Kang", type: "INJECTOR", brand: "Tien Kang", location: "Planta 1", status: "ACTIVE", purchaseDate: relativeDate(-510), notes: "Dos estaciones visibles y canales 1C/2C; modelo pendiente de confirmar en placa." } });
  const cutter = await prisma.machine.create({ data: { companyId: company.id, code: "MAQ-000003", name: "Mezclador Banbury 01", type: "OTHER", brand: "MixTech", model: "BM-80", serialNumber: "BM-8001", location: "Área de mezclado", status: "MAINTENANCE", purchaseDate: relativeDate(-340) } });
  const rotaryInjector = await prisma.machine.create({ data: { companyId: company.id, code: "MAQ-000004", name: "Inyectora rotativa Tien Kang", type: "INJECTOR", brand: "Tien Kang", location: "Planta 2", status: "ACTIVE", notes: "HMI WEINVIEW; cantidad física de estaciones y modelo pendientes de confirmar en placa." } });
  await prisma.machineMaintenanceRecord.createMany({ data: [
    { machineId: press.id, type: "PREVENTIVE", performedAt: relativeDate(-95), nextDueAt: relativeDate(-5), provider: "Servicio Técnico Industrial", description: "Cambio de aceite y revisión de presión", cost: 850, downtimeHours: 5 },
    { machineId: injector.id, type: "PREVENTIVE", performedAt: relativeDate(-35), nextDueAt: relativeDate(55), provider: "TecnoMold Perú", description: "Limpieza de boquillas y calibración", cost: 620, downtimeHours: 3 },
    { machineId: cutter.id, type: "REPAIR", performedAt: relativeDate(-2), nextDueAt: relativeDate(88), provider: "MixTech Service", description: "Cambio de rodamientos y calibración de temperatura", cost: 1280, downtimeHours: 12, notes: "Equipo aún en validación" },
    { machineId: rotaryInjector.id, type: "PREVENTIVE", performedAt: relativeDate(-20), nextDueAt: relativeDate(70), provider: "Mantenimiento interno", description: "Inspección visual, limpieza y verificación general", cost: 280, downtimeHours: 2 },
  ] });

  await prisma.machineParameterSheet.create({ data: {
    machineId: injector.id, revision: 1, name: "Lectura observada · ST.1 · canales 1C/2C", configurationType: "STATIC_INJECTOR", application: "Configuración observada en HMI", material: "Por confirmar", createdById: operatorUser.id,
    notes: "Valores transcritos de fotografías. Verificar unidades, material, molde y placa antes de utilizarlos.",
    parameters: { create: [
      { scope: "STATION", station: "ST.1", channel: "1C", groupName: "Presión", parameter: "Primera inyección", value: "70", unit: "kg/cm²", sortOrder: 0 },
      { scope: "STATION", station: "ST.1", channel: "2C", groupName: "Presión", parameter: "Primera inyección", value: "90", unit: "kg/cm²", sortOrder: 1 },
      { scope: "STATION", station: "ST.1", channel: "1C", groupName: "Flujo", parameter: "Primera inyección", value: "50", unit: "%", sortOrder: 2 },
      { scope: "STATION", station: "ST.1", channel: "2C", groupName: "Flujo", parameter: "Primera inyección", value: "95", unit: "%", sortOrder: 3 },
      { scope: "STATION", station: "ST.1", channel: "1C", groupName: "Tiempo / ciclo", parameter: "Tiempo de soporte", value: "7", notes: "Unidad pendiente de confirmar", sortOrder: 4 },
      { scope: "STATION", station: "ST.1", channel: "2C", groupName: "Tiempo / ciclo", parameter: "Tiempo de soporte", value: "7", notes: "Unidad pendiente de confirmar", sortOrder: 5 },
      { scope: "TEMPERATURE", channel: "INJ-1", groupName: "Zonas térmicas", parameter: "Zona 1 · SV", value: "142", unit: "°C", sortOrder: 6 },
      { scope: "TEMPERATURE", channel: "INJ-2", groupName: "Zonas térmicas", parameter: "Zona 1 · SV", value: "138", unit: "°C", sortOrder: 7 },
    ] },
  } });
  await prisma.machineParameterSheet.create({ data: {
    machineId: rotaryInjector.id, revision: 1, name: "Lectura observada · estaciones 16 y 17", configurationType: "ROTARY_INJECTOR", application: "Configuración observada en HMI", material: "Por confirmar", createdById: operatorUser.id,
    notes: "Valores observados, no especificaciones del fabricante. Las unidades de presión, flujo y tiempo están pendientes de confirmar.",
    parameters: { create: [
      { scope: "STATION", station: "ST.16", groupName: "Presión", parameter: "Inyección 1", value: "98", sortOrder: 0 },
      { scope: "STATION", station: "ST.16", groupName: "Flujo", parameter: "Inyección 1", value: "20", sortOrder: 1 },
      { scope: "STATION", station: "ST.16", groupName: "Ra.", parameter: "Inyección 1", value: "60", unit: "%", sortOrder: 2 },
      { scope: "STATION", station: "ST.17", groupName: "Presión", parameter: "Inyección 1", value: "75", sortOrder: 3 },
      { scope: "STATION", station: "ST.17", groupName: "Flujo", parameter: "Inyección 1", value: "60", sortOrder: 4 },
      { scope: "STATION", station: "ST.17", groupName: "Ra.", parameter: "Inyección 1", value: "60", unit: "%", sortOrder: 5 },
      { scope: "TEMPERATURE", groupName: "Zonas térmicas", parameter: "Temperatura 1 · SV", value: "154.0", unit: "°C", sortOrder: 6 },
      { scope: "TEMPERATURE", groupName: "Zonas térmicas", parameter: "Temperatura 2 · SV", value: "168", unit: "°C", sortOrder: 7 },
      { scope: "TEMPERATURE", groupName: "Zonas térmicas", parameter: "Temperatura 3 · SV", value: "188", unit: "°C", sortOrder: 8 },
      { scope: "TEMPERATURE", groupName: "Zonas térmicas", parameter: "Temperatura 4 · SV", value: "188", unit: "°C", sortOrder: 9 },
    ] },
  } });

  const urbanVersionId = urbanRecipe.versions[0].id;
  const urbanRedVersionId = urbanRedRecipe.versions[0].id;
  const industrialVersionId = industrialRecipe.versions[0].id;
  const productionLinkedOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000001`, customerId: customerStore.id, customerBrandId: storeBrand.id, requestedAt: relativeDate(-2), promisedAt: relativeDate(3), notes: "Pedido bicolor vinculado a producción; prioridad 1", lines: [
    { productVariantId: urban38Bicolor.id, fenceItemId: materialByCode.get("DEMO-MP-VIRA")!.id, quantity: 10, unitPrice: 22.5 },
    { productVariantId: urban39Bicolor.id, fenceItemId: materialByCode.get("DEMO-MP-VIRA")!.id, quantity: 10, unitPrice: 22.5 },
    { productVariantId: urban40Bicolor.id, fenceItemId: materialByCode.get("DEMO-MP-VIRA")!.id, quantity: 10, unitPrice: 22.5 },
  ] });

  const completedProduction = await createDemoProduction({
    companyId: company.id, userId: operatorUser.id, number: `OP-${businessYear}-000001`, warehouseId: warehouse.id,
    recipeVersionId: urbanVersionId, materialItemId: materialByCode.get("DEMO-MP-TR")!.id, machineId: press.id, priority: 2,
    plannedAt: relativeDate(-12), operatorName: "Carlos Rojas", processType: "PRENSA", modelLogo: "Urbana Flex / LK", brandColor: "Negro",
    pressNumber: "PR-01", pressLoad: "52 kg",
    sizeProgram: [
      { productVariantId: urban38Black.id, requestedPairs: 12 },
      { productVariantId: urban39Black.id, requestedPairs: 12 },
      { productVariantId: urban40Black.id, requestedPairs: 12 },
    ],
    productionTurns: [
      { date: relativeDate(-12).toISOString().slice(0, 10), quantities: [{ productVariantId: urban38Black.id, quantity: 8 }, { productVariantId: urban39Black.id, quantity: 8 }, { productVariantId: urban40Black.id, quantity: 6 }], observations: "Arranque y calibración de prensa" },
      { date: relativeDate(-11).toISOString().slice(0, 10), quantities: [{ productVariantId: urban38Black.id, quantity: 4 }, { productVariantId: urban39Black.id, quantity: 4 }, { productVariantId: urban40Black.id, quantity: 6 }], observations: "Curva completada sin incidencias" },
    ],
    components: [
      { itemId: materialByCode.get("DEMO-MP-VIRA")!.id, componentType: "CERCO_VIRA", quantity: 30, colorDetail: "Negro" },
      { itemId: materialByCode.get("DEMO-MP-INS-TAL")!.id, componentType: "INSERTO_TALON", quantity: 36, colorDetail: "Negro" },
    ],
  });
  await releaseDemoProduction(company.id, completedProduction.id);
  await startDemoProduction(company.id, completedProduction.id, operatorUser.id, relativeDate(-12, 8));
  await completeDemoProduction(company.id, completedProduction.id, operatorUser.id, [
    { productVariantId: urban38Black.id, quantity: 12 },
    { productVariantId: urban39Black.id, quantity: 12 },
    { productVariantId: urban40Black.id, quantity: 12 },
  ]);

  const activeProduction = await createDemoProduction({
    companyId: company.id, userId: operatorUser.id, number: `OP-${businessYear}-000002`, warehouseId: warehouse.id,
    recipeVersionId: urbanVersionId, secondaryRecipeVersionId: urbanRedVersionId, salesOrderIds: [productionLinkedOrder.id],
    customerBrandId: storeBrand.id,
    materialItemId: materialByCode.get("DEMO-MP-TR")!.id, machineId: press.id, priority: 1,
    plannedAt: relativeDate(0), operatorName: "Carlos Rojas", processType: "PRENSA", modelLogo: "Urbana Flex Bicolor / Paso Firme", brandColor: "Negro",
    pressNumber: "PR-01", pressLoad: "46 kg C1 + 14 kg C2",
    sizeProgram: [
      { productVariantId: urban38Bicolor.id, requestedPairs: 10 },
      { productVariantId: urban39Bicolor.id, requestedPairs: 10 },
      { productVariantId: urban40Bicolor.id, requestedPairs: 10 },
    ],
    productionTurns: [{ date: relativeDate(0).toISOString().slice(0, 10), quantities: [{ productVariantId: urban38Bicolor.id, quantity: 4 }, { productVariantId: urban39Bicolor.id, quantity: 4 }, { productVariantId: urban40Bicolor.id, quantity: 2 }], observations: "Primer turno registrado; orden continúa en proceso" }],
    components: [
      { itemId: materialByCode.get("DEMO-MP-VIRA")!.id, componentType: "CERCO_VIRA", quantity: 25, colorDetail: "Negro" },
      { itemId: materialByCode.get("DEMO-MP-INS-TAL")!.id, componentType: "INSERTO_TALON", quantity: 30, colorDetail: "Rojo" },
    ],
  });
  await releaseDemoProduction(company.id, activeProduction.id);
  await startDemoProduction(company.id, activeProduction.id, operatorUser.id);

  const reservedProduction = await createDemoProduction({
    companyId: company.id, userId: operatorUser.id, number: `OP-${businessYear}-000003`, warehouseId: warehouse.id,
    recipeVersionId: industrialVersionId, materialItemId: materialByCode.get("DEMO-MP-EVA")!.id, machineId: injector.id, priority: 2,
    plannedAt: relativeDate(1), operatorName: "María Salas", processType: "INYECTORA", modelLogo: "Industrial Grip", brandColor: "Negro",
    injectorNumber: "IN-01", curve: "170 °C / 55 s",
    sizeProgram: [{ productVariantId: industrial41Black.id, requestedPairs: 6 }, { productVariantId: industrial42Black.id, requestedPairs: 6 }],
  });
  await releaseDemoProduction(company.id, reservedProduction.id);
  await createDemoProduction({
    companyId: company.id, userId: operatorUser.id, number: `OP-${businessYear}-000004`, warehouseId: warehouse.id,
    recipeVersionId: urbanVersionId, materialItemId: materialByCode.get("DEMO-MP-PVC")!.id, machineId: press.id, priority: 3,
    plannedAt: relativeDate(4), operatorName: "María Salas", processType: "PRENSA", modelLogo: "Urbana Flex", brandColor: "Negro",
    pressNumber: "PR-01", sizeProgram: [{ productVariantId: urban40Black.id, requestedPairs: 12 }],
  });

  const draftOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000002`, customerId: customerRetail.id, requestedAt: relativeDate(-1), promisedAt: relativeDate(5), notes: "Pedido de muestra pendiente de confirmación", lines: [{ productVariantId: industrial41Black.id, quantity: 4, unitPrice: 25.9 }] });
  await prisma.quotation.create({ data: { companyId: company.id, customerId: customerRetail.id, currencyId: pen.id, number: `COT-${businessYear}-000100`, status: "DRAFT", issueDate: relativeDate(0), validUntil: relativeDate(15), promisedAt: relativeDate(20), exchangeRate: 1, discountRate: 0, taxRate: 18, paymentTerms: "50 % de adelanto y saldo contra entrega", deliveryTerms: "Entrega en planta del cliente", notes: "Cotización de demostración", lines: { create: [{ productVariantId: urban38Black.id, quantity: 12, unitPrice: 18.9 }, { productVariantId: urban39Black.id, quantity: 12, unitPrice: 18.9 }] } } });
  await prisma.quotation.create({ data: { companyId: company.id, customerId: customerStore.id, currencyId: pen.id, number: `COT-${businessYear}-000101`, status: "SENT", issueDate: relativeDate(-3), validUntil: relativeDate(7), promisedAt: relativeDate(12), exchangeRate: 1, discountRate: 5, taxRate: 18, paymentTerms: "Crédito a 15 días", deliveryTerms: "Recojo coordinado", notes: "Propuesta enviada al cliente", lines: { create: [{ productVariantId: urban38Bicolor.id, quantity: 20, unitPrice: 23.5 }, { productVariantId: urban39Bicolor.id, quantity: 20, unitPrice: 23.5 }] } } });
  await prisma.quotation.create({ data: { companyId: company.id, customerId: customerCorporate.id, currencyId: pen.id, number: `COT-${businessYear}-000102`, status: "APPROVED", issueDate: relativeDate(-2), validUntil: relativeDate(8), promisedAt: relativeDate(14), exchangeRate: 1, discountRate: 3, taxRate: 18, paymentTerms: "Transferencia contra entrega", deliveryTerms: "Despacho a Arequipa", notes: "Lista para convertir a pedido", lines: { create: [{ productVariantId: industrial41Black.id, quantity: 18, unitPrice: 26.5 }, { productVariantId: industrial42Black.id, quantity: 18, unitPrice: 26.5 }] } } });
  await prisma.quotation.create({ data: { companyId: company.id, customerId: customerRetail.id, currencyId: pen.id, salesOrderId: draftOrder.id, number: `COT-${businessYear}-000103`, status: "CONVERTED", issueDate: relativeDate(-5), validUntil: relativeDate(5), promisedAt: relativeDate(5), exchangeRate: 1, discountRate: 0, taxRate: 18, paymentTerms: "Pago al contado", deliveryTerms: "Entrega en Lima", notes: "Convertida al pedido demo", lines: { create: [{ productVariantId: industrial41Black.id, quantity: 4, unitPrice: 25.9 }] } } });
  const pickingOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000003`, customerId: customerStore.id, requestedAt: relativeDate(-4), promisedAt: relativeDate(1), notes: "Entrega prioritaria a planta de calzado", lines: [{ productVariantId: urban38Black.id, quantity: 4, unitPrice: 18.5 }, { productVariantId: urban39Black.id, quantity: 3, unitPrice: 18.5 }] });
  await confirmDemoSalesOrder(company.id, pickingOrder.id, warehouse.id);
  const readyOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000004`, customerId: customerCorporate.id, requestedAt: relativeDate(-6), promisedAt: relativeDate(0), notes: "Recojo coordinado con cliente", lines: [{ productVariantId: urban39Black.id, quantity: 4, unitPrice: 18 }, { productVariantId: urban40Black.id, quantity: 5, unitPrice: 18 }] });
  await confirmDemoSalesOrder(company.id, readyOrder.id, warehouse.id);
  const packingOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000005`, customerId: customerRetail.id, requestedAt: relativeDate(-5), promisedAt: relativeDate(2), notes: "Pedido en etapa de empaque", lines: [{ productVariantId: urban38Black.id, quantity: 2, unitPrice: 18.7 }, { productVariantId: urban40Black.id, quantity: 2, unitPrice: 18.7 }] });
  await confirmDemoSalesOrder(company.id, packingOrder.id, warehouse.id);
  const dispatchedOrder = await createDemoSalesOrder({ companyId: company.id, number: `PED-${businessYear}-000006`, customerId: customerRetail.id, requestedAt: relativeDate(-10), promisedAt: relativeDate(-3), notes: "Pedido de suelas despachado para historial", lines: [{ productVariantId: urban38Black.id, quantity: 3, unitPrice: 18.8 }, { productVariantId: urban40Black.id, quantity: 2, unitPrice: 18.8 }] });
  await confirmDemoSalesOrder(company.id, dispatchedOrder.id, warehouse.id);

  async function createPickPack(orderId: string, number: string, status: "PICKING" | "PACKING" | "READY", progressRatio: number) {
    const order = await prisma.salesOrder.findUniqueOrThrow({ where: { id: orderId }, include: { lines: true } });
    const pickPack = await prisma.pickPackOrder.create({ data: { companyId: company.id, salesOrderId: order.id, warehouseId: warehouse.id, number, priority: number.endsWith("000001") ? "URGENT" : "NORMAL", status, startedAt: relativeDate(-1), packingStartedAt: status === "PACKING" || status === "READY" ? relativeDate(0, 8) : null, readyAt: status === "READY" ? relativeDate(0, 9) : null, carrier: "Transporte Demo Express", shippingDocument: status === "READY" ? `GR-${number.slice(-6)}` : null, notes: "Escenario temporal para presentación", lines: { create: order.lines.map((line) => { const requested = Number(line.quantity); return { salesOrderLineId: line.id, warehouseLocation: "A-01-03", requestedQuantity: line.quantity, pickedQuantity: status === "PICKING" ? Math.max(1, Math.floor(requested * progressRatio)) : requested, packedQuantity: status === "PACKING" ? Math.max(1, Math.floor(requested * progressRatio)) : status === "READY" ? requested : 0 }; }) }, packages: status === "PACKING" || status === "READY" ? { create: [{ packageNumber: 1, packageType: "Caja master", weight: 8.5, length: 60, width: 40, height: 35, notes: status === "READY" ? "Contenido verificado" : "Empaque parcial" }] } : undefined } });
    if (status === "READY") await prisma.salesOrder.update({ where: { id: order.id }, data: { status: "READY" } });
    return pickPack;
  }

  await createPickPack(pickingOrder.id, `PP-${businessYear}-000001`, "PICKING", 0.6);
  await createPickPack(packingOrder.id, `PP-${businessYear}-000002`, "PACKING", 0.5);
  await createPickPack(readyOrder.id, `PP-${businessYear}-000003`, "READY", 1);
  await createPickPack(dispatchedOrder.id, `PP-${businessYear}-000004`, "READY", 1);
  await dispatchDemoSalesOrder(company.id, dispatchedOrder.id, adminUser.id);

  const demoSale = await prisma.sale.create({ data: {
    companyId: company.id, customerId: customerRetail.id, currencyId: pen.id, number: `VTA-${businessYear}-000100`, status: "ISSUED", paymentStatus: "PARTIAL",
    documentType: "SALE_NOTE", documentSeries: "NV01", documentNumber: "000100", issueDate: relativeDate(-3), dueDate: relativeDate(7), exchangeRate: 1, discountRate: 0, taxRate: 18,
    paymentMethod: "TRANSFER", notes: "Venta demo generada desde un pedido ya despachado; no vuelve a mover stock.",
    salesOrders: { create: [{ salesOrderId: dispatchedOrder.id }] },
    lines: { create: [{ productVariantId: urban38Black.id, quantity: 3, unitPrice: 18.8 }, { productVariantId: urban40Black.id, quantity: 2, unitPrice: 18.8 }] },
  } });
  await prisma.salePayment.create({ data: { saleId: demoSale.id, amount: 50, paymentDate: relativeDate(-2), method: "TRANSFER", reference: "DEMO-OP-001", notes: "Adelanto de demostración", createdById: adminUser.id } });

  await prisma.importJob.create({ data: { companyId: company.id, createdById: adminUser.id, module: "INVENTORY", fileName: "plantilla_almacen_demo.xlsx", status: "COMPLETED", totalRows: 23, successRows: 23, errorRows: 0, finishedAt: relativeDate(-16) } });
  await prisma.importJob.create({ data: { companyId: company.id, createdById: adminUser.id, module: "PURCHASES", fileName: "compras_revision_demo.xlsx", status: "FAILED", totalRows: 4, successRows: 3, errorRows: 1, finishedAt: relativeDate(-2), errors: { create: [{ rowNumber: 5, field: "Documento / guía", code: "DUPLICATE_DOCUMENT", message: "La compra ya existe y fue omitida; los demás registros nuevos sí se procesaron.", rawData: { documento: "F001-001842" } }] } } });

  await prisma.calendarEvent.createMany({ data: [
    { companyId: company.id, createdById: demoUser.id, title: "[DEMO] Reunión de planificación semanal", type: "MEETING", priority: "NORMAL", status: "PENDING", startAt: relativeDate(1, 9), endAt: relativeDate(1, 10), description: "Revisión de producción, pedidos y abastecimiento", reminderMinutes: 30 },
    { companyId: company.id, createdById: operatorUser.id, title: "[DEMO] Inventario cíclico de materias primas", type: "INVENTORY", priority: "HIGH", status: "PENDING", startAt: relativeDate(2, 8), endAt: relativeDate(2, 12), description: "Pesaje de caucho, PVC, TR, EVA, PU y aditivos", reminderMinutes: 60 },
    { companyId: company.id, createdById: adminUser.id, title: `[DEMO] Coordinar entrega PED-${businessYear}-000004`, type: "TASK", priority: "URGENT", status: "PENDING", startAt: relativeDate(0, 15), description: "Confirmar transporte y documento de salida", reminderMinutes: 30 },
    { companyId: company.id, createdById: operatorUser.id, title: `[DEMO] Cierre de orden OP-${businessYear}-000002`, type: "TASK", priority: "HIGH", status: "PENDING", startAt: relativeDate(1, 16), description: "Completar los turnos y registrar la salida por talla", reminderMinutes: 45 },
    { companyId: company.id, createdById: demoUser.id, title: "[DEMO] Capacitación de seguridad", type: "OTHER", priority: "LOW", status: "COMPLETED", startAt: relativeDate(-3, 11), endAt: relativeDate(-3, 12), description: "Actividad completada para mostrar el historial" },
  ] });
  await prisma.notification.createMany({ data: [
    { companyId: company.id, userId: demoUser.id, type: "DEMO_STOCK", title: "Stock bajo de óxido de zinc", message: "El stock disponible está por debajo del mínimo configurado.", data: { itemCode: "MP-000010" } },
    { companyId: company.id, userId: demoUser.id, type: "DEMO_MAINTENANCE", title: "Mantenimiento vencido", message: "La prensa hidráulica 01 requiere programación de mantenimiento.", data: { machineCode: "MAQ-000001" } },
    { companyId: company.id, userId: demoUser.id, type: "DEMO_ORDER", title: "Pedido próximo a entrega", message: `El pedido PED-${businessYear}-000004 debe entregarse hoy.`, data: { orderNumber: `PED-${businessYear}-000004` } },
  ] });
  await prisma.auditLog.createMany({ data: [
    { companyId: company.id, userId: demoUser.id, module: "auth", entity: "Session", entityId: demoUser.id, action: "LOGIN", ipAddress: "192.168.1.10", userAgent: "Chrome · Equipo de gerencia", requestPath: "/api/v1/auth/login", createdAt: relativeDate(-4, 8) },
    { companyId: company.id, userId: adminUser.id, module: "purchases", entity: "Purchase", entityId: polymerPurchase.id, action: "APPROVE", afterData: { code: `CMP-${businessYear}-000001`, status: "APPROVED" }, requestPath: `/api/v1/purchases/${polymerPurchase.id}/approve`, createdAt: relativeDate(-18, 11) },
    { companyId: company.id, userId: operatorUser.id, module: "inventory", entity: "InventoryTransformation", entityId: intermediateRecipe.id, action: "COMPLETE", afterData: { number: `TRF-${businessYear}-000001`, outputQuantity: 24, wasteQuantity: 1 }, requestPath: `/api/v1/recipes/${intermediateRecipe.id}/produce-to-inventory`, createdAt: relativeDate(-9, 12) },
    { companyId: company.id, userId: operatorUser.id, module: "production", entity: "ProductionOrder", entityId: completedProduction.id, action: "COMPLETE", afterData: { number: `OP-${businessYear}-000001`, producedQuantity: 36 }, requestPath: `/api/v1/production/${completedProduction.id}/complete`, createdAt: relativeDate(-10, 16) },
    { companyId: company.id, userId: adminUser.id, module: "imports", entity: "ImportJob", entityId: company.id, action: "IMPORT", afterData: { module: "INVENTORY", fileName: "plantilla_almacen_demo.xlsx", successRows: 23 }, requestPath: "/api/v1/imports/confirm", createdAt: relativeDate(-16, 14) },
    { companyId: company.id, userId: demoUser.id, module: "inventory", entity: "InventoryReport", entityId: company.id, action: "EXPORT", afterData: { format: "XLSX", range: "Últimos 30 días" }, requestPath: "/api/v1/exports/INVENTORY", createdAt: relativeDate(-1, 17) },
    { companyId: company.id, userId: operatorUser.id, module: "production", entity: "Module", entityId: "production", action: "MODULE_ACCESS", ipAddress: "192.168.1.48", userAgent: "Chrome · Tablet de planta", requestPath: "/dashboard/production", createdAt: relativeHours(-1.5) },
    { companyId: company.id, userId: demoUser.id, module: "dashboard", entity: "Module", entityId: "dashboard", action: "MODULE_ACCESS", ipAddress: "192.168.1.10", userAgent: "Chrome · Equipo de gerencia", requestPath: "/dashboard", createdAt: relativeHours(-0.5) },
  ] });

  await prisma.correlativeCounter.createMany({ data: [
    { companyId: company.id, scope: "SUPPLIER", year: 0, value: 102 },
    { companyId: company.id, scope: "CUSTOMER", year: 0, value: 102 },
    { companyId: company.id, scope: "INVENTORY_RAW", year: 0, value: 17 },
    { companyId: company.id, scope: "INVENTORY_WASTE", year: 0, value: 5 },
    { companyId: company.id, scope: "INVENTORY_INTERMEDIATE", year: 0, value: 1 },
    { companyId: company.id, scope: "INVENTORY_TRANSFORMATION", year: businessYear, value: 1 },
    { companyId: company.id, scope: "RECIPE", year: 0, value: 4 },
    { companyId: company.id, scope: "MACHINE", year: 0, value: 4 },
    { companyId: company.id, scope: "PRODUCT", year: businessYear, value: 2 },
    { companyId: company.id, scope: "PURCHASE", year: businessYear, value: 5 },
    { companyId: company.id, scope: "PRODUCTION", year: businessYear, value: 4 },
    { companyId: company.id, scope: "SALES_ORDER", year: businessYear, value: 6 },
    { companyId: company.id, scope: "PICK_PACK", year: businessYear, value: 4 },
  ], skipDuplicates: true });

  console.log("Datos temporales de demostración preparados.");
  console.log(`Empresa: ${DEMO_COMPANY_NAME}`);
  console.log(`Usuario: ${DEMO_USERNAME}`);
  console.log(`Contraseña: ${DEMO_PASSWORD}`);
  console.log("Para eliminarlos: npm run demo:cleanup");
}

main()
  .catch(async (error: unknown) => {
    console.error(error);
    try { await removeDemoCompany(); } catch { /* Mantiene el error original. */ }
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
