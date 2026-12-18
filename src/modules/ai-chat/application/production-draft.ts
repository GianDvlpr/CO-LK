import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { productVariantColorLabel } from "@/modules/products/domain/product-sku";
import type { AiProductionDraft } from "@/modules/ai-chat/domain/types";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

const optionalText = z.preprocess(
  (value) => value === null || value === "" ? undefined : value,
  z.string().trim().min(1).max(120).optional(),
);

export const prepareProductionSchema = z.object({
  orderReference: z.preprocess(
    (value) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value,
    z.string().trim().min(1).max(120),
  ),
  matrixCode: optionalText,
  color: optionalText,
  warehouseCode: optionalText,
  plannedAt: z.preprocess(
    (value) => value === null || value === "" ? undefined : value,
    z.string().regex(isoDate).optional(),
  ),
  priority: z.coerce.number().int().min(1).max(3).default(2),
});

type ProductionPreparationResult = {
  kind: "production_preview";
  ready: boolean;
  issues: string[];
  draft?: AiProductionDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function invalid(issues: string[], candidates?: Record<string, unknown>): ProductionPreparationResult {
  return {
    kind: "production_preview",
    ready: false,
    issues,
    candidates,
    instruction: "Explica únicamente los datos que faltan o son ambiguos. No afirmes que existe una orden de producción creada.",
  };
}

function key(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function limaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function prepareProductionDraft(database: PrismaClient, companyId: string, rawInput: unknown): Promise<ProductionPreparationResult> {
  const input = prepareProductionSchema.parse(rawInput);
  const reference = input.orderReference;
  const fullCode = /^PED-(\d{4})-(\d{1,12})$/i.exec(reference);
  const suffix = /^\d{1,12}$/.test(reference) ? reference.replace(/^0+(?=\d)/, "").padStart(6, "0") : undefined;
  const explicitCode = Boolean(fullCode || suffix);
  const orders = await database.salesOrder.findMany({
    where: {
      companyId,
      ...(fullCode ? { number: `PED-${fullCode[1]}-${fullCode[2].replace(/^0+(?=\d)/, "").padStart(6, "0")}` }
        : suffix ? { number: { startsWith: "PED-", endsWith: `-${suffix}` } }
        : {
          fulfillment: "TO_PRODUCE" as const,
          status: { in: ["CONFIRMED" as const, "IN_PRODUCTION" as const] },
          lines: { some: { productionOrderId: null } },
          OR: [
            { number: { contains: reference, mode: "insensitive" } },
            { customer: { name: { contains: reference, mode: "insensitive" } } },
          ],
        }),
    },
    orderBy: { requestedAt: "desc" },
    take: 12,
    select: {
      id: true,
      number: true,
      status: true,
      fulfillment: true,
      customerBrandId: true,
      customer: { select: { id: true, code: true, name: true } },
      customerBrand: { select: { id: true, name: true } },
      lines: {
        where: { productionOrderId: null },
        select: {
          quantity: true,
          fenceItemId: true,
          toeInsertItemId: true,
          heelInsertItemId: true,
          productVariant: {
            select: {
              id: true,
              sku: true,
              productId: true,
              product: { select: { code: true, matrixCode: true, name: true } },
              size: { select: { code: true, name: true, sortOrder: true } },
              color: { select: { id: true, name: true } },
              secondaryColor: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  });

  const exact = orders.filter((order) => key(order.number) === key(reference));
  const order = exact.length === 1 ? exact[0] : orders.length === 1 ? orders[0] : undefined;
  if (!order) {
    const examples = orders.slice(0, 5).map((item) => item.number).join(", ");
    return invalid(
      [orders.length ? `La referencia coincide con varios pedidos (${examples}). Indica el código completo del pedido.`
        : explicitCode ? `No encontré un pedido que coincida con «${reference}».`
        : "No encontré un pedido confirmado, para producir y con líneas pendientes que coincida con la referencia."],
      orders.length ? { orders: orders.map((item) => ({ number: item.number, customer: item.customer.name })) } : undefined,
    );
  }
  if (order.status === "DRAFT") {
    return invalid([`El pedido ${order.number} está en borrador. Confírmalo en Pedidos antes de crear la orden de producción.`]);
  }
  if (order.status !== "CONFIRMED" && order.status !== "IN_PRODUCTION") {
    const state = { READY: "listo para despacho", DISPATCHED: "despachado", CANCELLED: "cancelado" }[order.status];
    return invalid([`El pedido ${order.number} está ${state}. Solo pueden programarse pedidos confirmados o en producción.`]);
  }
  if (order.fulfillment !== "TO_PRODUCE") {
    return invalid([`El pedido ${order.number} tiene atención Desde stock. Para programar producción debe tener atención Para producir.`]);
  }
  if (!order.lines.length) {
    return invalid([`El pedido ${order.number} no tiene líneas pendientes de asignar a una orden de producción.`]);
  }

  const warehouses = await database.warehouse.findMany({
    where: { companyId, active: true },
    select: { id: true, code: true, name: true },
    orderBy: { name: "asc" },
  });
  const requestedWarehouse = input.warehouseCode
    ? warehouses.filter((item) => key(item.code) === key(input.warehouseCode!) || key(item.name) === key(input.warehouseCode!))
    : [];
  const warehouse = input.warehouseCode
    ? requestedWarehouse.length === 1 ? requestedWarehouse[0] : undefined
    : warehouses.find((item) => key(item.code) === "PRINCIPAL") ?? (warehouses.length === 1 ? warehouses[0] : undefined);
  if (!warehouse) {
    return invalid(
      [input.warehouseCode ? "No existe un único almacén activo con el código o nombre indicado." : "Indica el almacén donde se registrará la producción."],
      { warehouses: warehouses.map((item) => ({ code: item.code, name: item.name })) },
    );
  }

  type Line = (typeof order.lines)[number];
  const groups = new Map<string, Line[]>();
  for (const line of order.lines) {
    const variant = line.productVariant;
    const signature = [
      variant.productId,
      variant.color.id,
      variant.secondaryColor?.id ?? "",
      order.customerBrandId ?? "",
      line.fenceItemId ?? "",
      line.toeInsertItemId ?? "",
      line.heelInsertItemId ?? "",
    ].join("|");
    groups.set(signature, [...(groups.get(signature) ?? []), line]);
  }

  let compatibleGroups = [...groups.values()];
  if (input.matrixCode) {
    const matrix = key(input.matrixCode);
    compatibleGroups = compatibleGroups.filter((lines) => {
      const product = lines[0].productVariant.product;
      return [product.matrixCode, product.code, product.name].some((value) => key(value).includes(matrix));
    });
  }
  if (input.color) {
    const color = key(input.color);
    compatibleGroups = compatibleGroups.filter((lines) => key(productVariantColorLabel(lines[0].productVariant.color.name, lines[0].productVariant.secondaryColor?.name)).includes(color));
  }
  if (compatibleGroups.length !== 1) {
    const candidates = [...groups.values()].map((lines) => ({
      matrixCode: lines[0].productVariant.product.matrixCode,
      product: lines[0].productVariant.product.name,
      color: productVariantColorLabel(lines[0].productVariant.color.name, lines[0].productVariant.secondaryColor?.name),
      pairs: lines.reduce((total, line) => total.add(line.quantity), new Decimal(0)).toString(),
    }));
    return invalid(
      [compatibleGroups.length === 0 ? "El pedido no tiene una combinación pendiente con la matriz o color indicado." : "El pedido contiene varias combinaciones de producto, color o adiciones. Indica la matriz y, si hace falta, el color."],
      { groups: candidates },
    );
  }

  const lines = compatibleGroups[0];
  const totalPairs = lines.reduce((total, line) => total.add(line.quantity), new Decimal(0));
  const first = lines[0];
  const componentInputs = [
    first.fenceItemId ? { itemId: first.fenceItemId, componentType: "CERCO_VIRA" as const } : null,
    first.toeInsertItemId ? { itemId: first.toeInsertItemId, componentType: "INSERTO_PUNTA" as const } : null,
    first.heelInsertItemId ? { itemId: first.heelInsertItemId, componentType: "INSERTO_TALON" as const } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const componentItems = componentInputs.length ? await database.inventoryItem.findMany({
    where: { companyId, active: true, id: { in: componentInputs.map((item) => item.itemId) } },
    select: { id: true, code: true, name: true },
  }) : [];
  if (componentItems.length !== componentInputs.length) return invalid(["Una de las adiciones del pedido ya no está disponible en Almacén."]);

  const product = first.productVariant.product;
  const draft: AiProductionDraft = {
    salesOrder: { id: order.id, number: order.number, customer: order.customer },
    warehouse,
    product: { code: product.code, matrixCode: product.matrixCode, name: product.name },
    plannedAt: input.plannedAt ?? limaDate(),
    priority: input.priority,
    customerBrand: order.customerBrand ?? undefined,
    color: productVariantColorLabel(first.productVariant.color.name, first.productVariant.secondaryColor?.name),
    lines: [...lines]
      .sort((left, right) => left.productVariant.size.sortOrder - right.productVariant.size.sortOrder)
      .map((line) => ({
        productVariantId: line.productVariant.id,
        sku: line.productVariant.sku,
        size: line.productVariant.size.code || line.productVariant.size.name,
        color: productVariantColorLabel(line.productVariant.color.name, line.productVariant.secondaryColor?.name),
        requestedPairs: new Decimal(line.quantity).toString(),
      })),
    components: componentInputs.map((component) => {
      const item = componentItems.find((candidate) => candidate.id === component.itemId)!;
      return { ...component, code: item.code, name: item.name, quantity: totalPairs.toString() };
    }),
    totalPairs: totalPairs.toString(),
  };
  return {
    kind: "production_preview",
    ready: true,
    issues: [],
    draft,
    instruction: "Presenta una vista previa breve. Indica que se creará en borrador, sin reservar materiales ni iniciar producción, únicamente cuando el usuario confirme en la interfaz.",
  };
}

export function isReadyProductionPreparation(value: unknown): value is ProductionPreparationResult & { ready: true; draft: AiProductionDraft } {
  return Boolean(value && typeof value === "object" && (value as ProductionPreparationResult).kind === "production_preview" && (value as ProductionPreparationResult).ready && (value as ProductionPreparationResult).draft);
}
