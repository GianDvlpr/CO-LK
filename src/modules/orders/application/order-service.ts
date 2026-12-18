import Decimal from "decimal.js";
import { Prisma, type PrismaClient, type SalesOrderFulfillment } from "@prisma/client";
import { nextBusinessCode } from "@/lib/database/business-code";

export class OrderError extends Error { constructor(public readonly code: string, message: string) { super(message); this.name = "OrderError"; } }
type OrderLineInput = { productVariantId: string; fenceItemId?: string | null; toeInsertItemId?: string | null; heelInsertItemId?: string | null; quantity: Decimal.Value; unitPrice: Decimal.Value };
function componentIds(lines: Array<Pick<OrderLineInput, "fenceItemId" | "toeInsertItemId" | "heelInsertItemId">>) { return [...new Set(lines.flatMap((line) => [line.fenceItemId, line.toeInsertItemId, line.heelInsertItemId]).filter((id): id is string => Boolean(id)))]; }
async function lock(tx: Prisma.TransactionClient, warehouseId: string, itemId: string) { const key = `${warehouseId}:${itemId}:GLOBAL`; await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`; }
async function sequence(tx: Prisma.TransactionClient, companyId: string) { const value = await tx.correlativeCounter.upsert({ where: { companyId_scope_year: { companyId, scope: "INVENTORY_POSTING", year: 0 } }, update: { value: { increment: 1 } }, create: { companyId, scope: "INVENTORY_POSTING", year: 0, value: 1 }, select: { value: true } }); return BigInt(value.value); }
async function mainWarehouse(tx: Prisma.TransactionClient, companyId: string) { return (await tx.warehouse.findFirst({ where: { companyId, active: true, code: "PRINCIPAL" } })) ?? await tx.warehouse.findFirst({ where: { companyId, active: true }, orderBy: { name: "asc" } }); }
async function register(tx: Prisma.TransactionClient, companyId: string, userId: string, orderId: string, action: string, status: string, details: Prisma.InputJsonObject = {}) { await tx.auditLog.create({ data: { companyId, userId, entity: "SalesOrder", entityId: orderId, action, afterData: { status, ...details } } }); await tx.outboxEvent.create({ data: { companyId, topic: `private-company-${companyId}`, eventName: `order.${action.toLowerCase()}.v1`, aggregateId: orderId, payload: { salesOrderId: orderId, status } } }); }

export async function createSalesOrder(database: PrismaClient, command: { companyId: string; userId: string; number?: string; customerId: string; customerBrandId?: string | null; requestedAt: Date; promisedAt?: Date; notes?: string | null; fulfillment?: SalesOrderFulfillment; lines: OrderLineInput[] }) {
  if (!command.lines.length || new Set(command.lines.map((line) => line.productVariantId)).size !== command.lines.length) throw new OrderError("ORDER_INVALID_LINES", "El pedido requiere variantes únicas.");
  for (const line of command.lines) if (!new Decimal(line.quantity).greaterThan(0) || new Decimal(line.unitPrice).isNegative()) throw new OrderError("ORDER_INVALID_LINES", "Las cantidades deben ser positivas y los precios no pueden ser negativos.");
  return database.$transaction(async (tx) => {
    const requestedComponentIds = componentIds(command.lines);
    const [customer, customerBrand, variants, components] = await Promise.all([tx.customer.findFirst({ where: { id: command.customerId, companyId: command.companyId, active: true } }), command.customerBrandId ? tx.customerBrand.findFirst({ where: { id: command.customerBrandId, customerId: command.customerId, active: true, customer: { companyId: command.companyId, active: true } } }) : null, tx.productVariant.findMany({ where: { id: { in: command.lines.map((line) => line.productVariantId) }, active: true, product: { companyId: command.companyId, active: true } } }), tx.inventoryItem.findMany({ where: { id: { in: requestedComponentIds }, companyId: command.companyId, active: true, type: "COMPONENT" } })]);
    if (!customer || (command.customerBrandId && !customerBrand) || variants.length !== command.lines.length || components.length !== requestedComponentIds.length) throw new OrderError("ORDER_INVALID_REFERENCE", "El cliente, la marca, alguna variante o alguno de los componentes no es válido.");
    const number = command.number ?? await nextBusinessCode(tx, command.companyId, "SALES_ORDER", command.requestedAt);
    const order = await tx.salesOrder.create({ data: { companyId: command.companyId, customerId: customer.id, customerBrandId: customerBrand?.id ?? null, number, requestedAt: command.requestedAt, promisedAt: command.promisedAt, notes: command.notes, fulfillment: command.fulfillment ?? "FROM_STOCK", lines: { create: command.lines.map((line) => ({ productVariantId: line.productVariantId, fenceItemId: line.fenceItemId || null, toeInsertItemId: line.toeInsertItemId || null, heelInsertItemId: line.heelInsertItemId || null, quantity: new Decimal(line.quantity), unitPrice: new Decimal(line.unitPrice) })) } } });
    await register(tx, command.companyId, command.userId, order.id, "CREATE", "DRAFT", { customerId: customer.id, customerBrandId: customerBrand?.id ?? null }); return order;
  });
}

export async function updateSalesOrder(database: PrismaClient, command: { companyId: string; userId: string; orderId: string; customerId: string; customerBrandId?: string | null; requestedAt: Date; promisedAt?: Date; notes?: string | null; fulfillment?: SalesOrderFulfillment; lines: OrderLineInput[] }) {
  if (!command.lines.length || new Set(command.lines.map((line) => line.productVariantId)).size !== command.lines.length) throw new OrderError("ORDER_INVALID_LINES", "El pedido requiere variantes únicas.");
  for (const line of command.lines) if (!new Decimal(line.quantity).greaterThan(0) || new Decimal(line.unitPrice).isNegative()) throw new OrderError("ORDER_INVALID_LINES", "Las cantidades deben ser positivas y los precios no pueden ser negativos.");
  return database.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM sales_orders WHERE id = ${command.orderId}::uuid FOR UPDATE`;
    const current = await tx.salesOrder.findFirst({ where: { id: command.orderId, companyId: command.companyId }, include: { lines: { select: { fenceItemId: true, toeInsertItemId: true, heelInsertItemId: true } } } });
    if (!current) throw new OrderError("ORDER_NOT_FOUND", "El pedido no existe.");
    if (current.status !== "DRAFT") throw new OrderError("ORDER_INVALID_STATE", "Solo se puede editar un pedido en borrador.");
    const brandUnchanged = Boolean(command.customerBrandId && command.customerBrandId === current.customerBrandId && command.customerId === current.customerId);
    const requestedComponentIds = componentIds(command.lines);
    const existingComponentIds = componentIds(current.lines);
    const [customer, customerBrand, variants, components] = await Promise.all([
      tx.customer.findFirst({ where: { id: command.customerId, companyId: command.companyId, active: true } }),
      command.customerBrandId ? tx.customerBrand.findFirst({ where: brandUnchanged ? { id: command.customerBrandId, customerId: command.customerId, customer: { companyId: command.companyId } } : { id: command.customerBrandId, customerId: command.customerId, active: true, customer: { companyId: command.companyId, active: true } } }) : null,
      tx.productVariant.findMany({ where: { id: { in: command.lines.map((line) => line.productVariantId) }, active: true, product: { companyId: command.companyId, active: true } } }),
      tx.inventoryItem.findMany({ where: { id: { in: requestedComponentIds }, companyId: command.companyId, OR: [{ active: true, type: "COMPONENT" }, { id: { in: existingComponentIds } }] } }),
    ]);
    if (!customer || (command.customerBrandId && !customerBrand) || variants.length !== command.lines.length || components.length !== requestedComponentIds.length) throw new OrderError("ORDER_INVALID_REFERENCE", "El cliente, la marca, alguna variante o alguno de los componentes no es válido.");
    await tx.salesOrderLine.deleteMany({ where: { salesOrderId: current.id } });
    const order = await tx.salesOrder.update({ where: { id: current.id }, data: { customerId: customer.id, customerBrandId: customerBrand?.id ?? null, requestedAt: command.requestedAt, promisedAt: command.promisedAt ?? null, notes: command.notes ?? null, fulfillment: command.fulfillment ?? "FROM_STOCK", lines: { create: command.lines.map((line) => ({ productVariantId: line.productVariantId, fenceItemId: line.fenceItemId || null, toeInsertItemId: line.toeInsertItemId || null, heelInsertItemId: line.heelInsertItemId || null, quantity: new Decimal(line.quantity), unitPrice: new Decimal(line.unitPrice) })) } } });
    await register(tx, command.companyId, command.userId, order.id, "UPDATE", "DRAFT", { customerId: customer.id, customerBrandId: customerBrand?.id ?? null });
    return order;
  });
}

export async function confirmSalesOrder(database: PrismaClient, command: { companyId: string; userId: string; orderId: string; expectedUpdatedAt?: Date }) {
  return database.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM sales_orders WHERE id = ${command.orderId}::uuid FOR UPDATE`; const order = await tx.salesOrder.findFirst({ where: { id: command.orderId, companyId: command.companyId }, include: { lines: { include: { productVariant: true } } } });
    if (!order) throw new OrderError("ORDER_NOT_FOUND", "El pedido no existe."); if (order.status !== "DRAFT") throw new OrderError("ORDER_INVALID_STATE", "Solo puede confirmarse un pedido en borrador.");
    if (command.expectedUpdatedAt && order.updatedAt.getTime() !== command.expectedUpdatedAt.getTime()) {
      throw new OrderError("ORDER_CHANGED", "El pedido cambió después de la vista previa. Solicita una nueva antes de confirmarlo.");
    }
    if (order.fulfillment !== "TO_PRODUCE") {
      const warehouse = await mainWarehouse(tx, command.companyId); if (!warehouse) throw new OrderError("ORDER_NO_WAREHOUSE", "No existe un almacén activo para reservar stock.");
      for (const line of order.lines) { const itemId = line.productVariant.inventoryItemId; await lock(tx, warehouse.id, itemId); const balance = await tx.stockBalance.findFirst({ where: { warehouseId: warehouse.id, itemId, lotId: null } }); const available = new Decimal(balance?.onHandQuantity.toString() ?? 0).sub(balance?.reservedQuantity.toString() ?? 0); if (!balance || available.lessThan(line.quantity.toString())) throw new OrderError("ORDER_INSUFFICIENT_STOCK", `No existe stock disponible suficiente para ${line.productVariant.sku}.`); await tx.stockBalance.update({ where: { id: balance.id }, data: { reservedQuantity: { increment: line.quantity } } }); await tx.stockReservation.create({ data: { itemId, warehouseId: warehouse.id, referenceType: "SALES_ORDER", referenceId: order.id, quantity: line.quantity } }); }
    }
    const result = await tx.salesOrder.update({ where: { id: order.id }, data: { status: "CONFIRMED" } }); await register(tx, command.companyId, command.userId, order.id, "CONFIRM", "CONFIRMED"); return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function dispatchSalesOrder(database: PrismaClient, command: { companyId: string; userId: string; orderId: string; beforeTransition?: (tx: Prisma.TransactionClient) => Promise<void> }) {
  return database.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM sales_orders WHERE id = ${command.orderId}::uuid FOR UPDATE`;
    const order = await tx.salesOrder.findFirst({ where: { id: command.orderId, companyId: command.companyId }, include: { lines: { include: { productVariant: true } }, pickPackOrder: { include: { lines: true } } } });
    if (!order) throw new OrderError("ORDER_NOT_FOUND", "El pedido no existe.");
    if (order.status !== "READY" || order.pickPackOrder?.status !== "READY") throw new OrderError("ORDER_INVALID_STATE", "El pedido debe completar Pick & Pack antes del despacho.");
    await command.beforeTransition?.(tx);
    const warehouse = await tx.warehouse.findFirst({ where: { id: order.pickPackOrder.warehouseId, companyId: command.companyId, active: true } });
    if (!warehouse) throw new OrderError("ORDER_NO_WAREHOUSE", "El almacén de preparación no está disponible.");
    const packedByLine = new Map(order.pickPackOrder.lines.map((line) => [line.salesOrderLineId, new Decimal(line.packedQuantity.toString())]));
    const producedToOrder = order.fulfillment === "TO_PRODUCE";
    for (const line of order.lines) {
      const itemId = line.productVariant.inventoryItemId;
      const reservedQuantity = new Decimal(line.quantity.toString());
      const quantity = packedByLine.get(line.id) ?? new Decimal(0);
      await lock(tx, warehouse.id, itemId);
      const balance = await tx.stockBalance.findFirst({ where: { warehouseId: warehouse.id, itemId, lotId: null } });
      if (!balance || new Decimal(balance.onHandQuantity.toString()).lessThan(quantity) || (!producedToOrder && new Decimal(balance.reservedQuantity.toString()).lessThan(reservedQuantity))) throw new OrderError("ORDER_INSUFFICIENT_STOCK", `El saldo reservado de ${line.productVariant.sku} ya no es suficiente.`);
      const unitCost = new Decimal(balance.averageUnitCost.toString());
      const nextQty = new Decimal(balance.onHandQuantity.toString()).sub(quantity);
      const movementValue = quantity.mul(unitCost).toDecimalPlaces(4);
      const nextValue = nextQty.isZero() ? new Decimal(0) : new Decimal(balance.inventoryValue.toString()).sub(movementValue).toDecimalPlaces(4);
      await tx.stockBalance.update({ where: { id: balance.id }, data: { onHandQuantity: nextQty, ...(producedToOrder ? {} : { reservedQuantity: { decrement: reservedQuantity } }), inventoryValue: nextValue, averageUnitCost: nextQty.isZero() ? 0 : unitCost } });
      if (quantity.greaterThan(0)) await tx.stockMovement.create({ data: { itemId, warehouseId: warehouse.id, type: "SALES_DISPATCH", quantity: quantity.neg(), unitCost, movementValue: movementValue.neg(), balanceAfter: nextQty, valueAfter: nextValue, averageCostAfter: nextQty.isZero() ? 0 : unitCost, referenceType: "SALES_ORDER", referenceId: order.id, postingSequence: await sequence(tx, command.companyId), createdById: command.userId } });
    }
    await tx.stockReservation.updateMany({ where: { referenceType: "SALES_ORDER", referenceId: order.id, active: true }, data: { active: false } });
    await tx.pickPackOrder.update({ where: { id: order.pickPackOrder.id }, data: { status: "DISPATCHED", dispatchedAt: new Date() } });
    const result = await tx.salesOrder.update({ where: { id: order.id }, data: { status: "DISPATCHED" } });
    await register(tx, command.companyId, command.userId, order.id, "DISPATCH", "DISPATCHED");
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
