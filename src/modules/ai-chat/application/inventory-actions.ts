import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { commercialNumberFilter, orderReferenceSchema } from "@/modules/ai-chat/application/order-reference";
import type { AiInventoryAction, AiInventoryActionKind, AiToolDefinition } from "@/modules/ai-chat/domain/types";

export const inventoryActionPermissions = {
  release: "production.release", start: "production.start", complete: "production.complete", dispatch: "orders.dispatch",
} as const;
const actions = { prepare_production_release: "release", prepare_production_start: "start", prepare_production_completion: "complete", prepare_order_dispatch: "dispatch" } as const;
export function inventoryActionForTool(name: string): AiInventoryActionKind | undefined {
  return Object.hasOwn(actions, name) ? actions[name as keyof typeof actions] : undefined;
}

export function inventoryToolPermissions(name: string): readonly string[] {
  const action = inventoryActionForTool(name);
  if (action) return [inventoryActionPermissions[action]];
  if (name === "check_production_materials") return ["production.read"];
  if (name === "check_order_progress") return ["orders.read", "production.read", "pick_pack.read"];
  return [];
}

const quantity = z.union([z.string(), z.number()]).transform((value) => String(value).trim().replace(",", "."))
  .pipe(z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/));
const completionSchema = z.object({
  reference: orderReferenceSchema,
  outputs: z.array(z.object({ variant: z.string().trim().min(1).max(120), quantity })).min(1).max(80).nullish().transform((value) => value ?? undefined),
  producedQuantity: quantity.nullish().transform((value) => value ?? undefined),
  waste: z.array(z.object({ material: z.string().trim().min(1).max(120), quantity })).max(100).nullish().transform((value) => value ?? undefined),
});
export const inventoryConfirmationSchema = z.strictObject({
  id: z.uuid(), reference: orderReferenceSchema, action: z.enum(["release", "start", "complete", "dispatch"]),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  completion: completionSchema.optional(),
}).refine((value) => (value.action === "complete") === Boolean(value.completion));

const rowSchema = (field: "variant" | "material") => ({
  type: "array", items: { type: "object", properties: { [field]: { type: "string" }, quantity: { type: "string" } }, required: [field, "quantity"], additionalProperties: false },
});
export const inventoryActionTools: AiToolDefinition[] = [
  ["prepare_production_release", "Vista previa para liberar una orden de producción y reservar sus materiales."],
  ["prepare_production_start", "Vista previa para iniciar una orden liberada y consumir sus materiales."],
  ["prepare_production_completion", "Vista previa de cierre. Usa las cantidades reales por talla o SKU en outputs, o producedQuantity para insumo elaborado. Incluye waste por código de material, o [] únicamente si el usuario indicó sin merma."],
  ["prepare_order_dispatch", "Vista previa de despacho de un pedido con Pick & Pack listo y sus cantidades empacadas."],
  ["check_production_materials", "Consulta insumos necesarios, disponibles y faltantes para liberar una orden de producción."],
  ["check_order_progress", "Consulta qué falta para despachar un pedido, incluyendo producción y cantidades recogidas y empacadas por talla."],
].map(([name, description]) => ({
  name, description,
  inputSchema: {
    type: "object",
    properties: {
      reference: { type: "string", description: "Código OP o PED completo o correlativo abreviado tal como lo indicó el usuario." },
      ...(name === "prepare_production_completion" ? {
        outputs: rowSchema("variant"), producedQuantity: { type: "string" }, waste: rowSchema("material"),
      } : {}),
    },
    required: ["reference"], additionalProperties: false,
  },
}));

type ReadDb = Pick<Prisma.TransactionClient, "productionOrder" | "salesOrder" | "stockBalance" | "stockReservation" | "productVariant">;
type Output = { productVariantId: string; quantity: string };
type Waste = { productionMaterialId: string; quantity: string };
type Prepared = {
  kind: "inventory_action"; draft: AiInventoryAction;
  write?: { outputs?: Output[]; producedQuantity?: string; waste: Waste[] };
};
const failure = (...issues: string[]) => ({ kind: "inventory_action" as const, issues });
const decimal = (value: { toString(): string } | undefined | null) => new Decimal(value?.toString() ?? 0);
const same = (left: string, right: string) => left.trim().toUpperCase() === right.trim().toUpperCase();
function preview(draft: Omit<AiInventoryAction, "revision">, version: unknown, write?: Prepared["write"]): Prepared {
  const revision = createHash("sha256").update(JSON.stringify([draft, version, write])).digest("hex");
  return { kind: "inventory_action", draft: { ...draft, revision }, write };
}

export async function prepareInventoryOperation(db: ReadDb, companyId: string, name: string, raw: unknown, id?: string): Promise<Prepared | ReturnType<typeof failure> | Record<string, unknown>> {
  const action = inventoryActionForTool(name);
  const input = completionSchema.safeParse(raw);
  const forOrder = action === "dispatch" || name === "check_order_progress";
  const number = input.success ? commercialNumberFilter(forOrder ? "PED" : "OP", input.data.reference) : undefined;
  if (!input.success || !number) return failure("Indica el código completo o correlativo y revisa las cantidades indicadas.");
  const filter = { companyId, ...(id ? { id } : { number }) };
  if (forOrder) {
    const matches = await db.salesOrder.findMany({
      where: filter, take: 5, orderBy: { number: "desc" },
      include: {
        pickPackOrder: { include: { warehouse: { select: { code: true, name: true, active: true } } } },
        lines: { orderBy: { id: "asc" }, include: {
          productVariant: { select: { sku: true, inventoryItemId: true, size: { select: { code: true } } } },
          productionOrder: { select: { number: true, status: true } }, pickPackLine: { select: { pickedQuantity: true, packedQuantity: true } },
        } },
      },
    });
    if (matches.length !== 1) return failure(matches.length ? `Indica el código completo del pedido: ${matches.map((item) => item.number).join(", ")}.` : "No encontré el pedido.");
    const order = matches[0];
    const pick = order.pickPackOrder;
    if (name === "check_order_progress") {
      const nextStep = {
        DRAFT: "Confirmar el pedido.", CANCELLED: "Pedido cancelado.", DISPATCHED: "Pedido ya despachado.",
        CONFIRMED: "Revisar la atención y preparar Pick & Pack.", IN_PRODUCTION: "Terminar las órdenes de producción pendientes.",
        READY: "Preparar Pick & Pack.",
      }[order.status];
      const pickStep = pick && ({ PENDING: "Iniciar picking.", PICKING: "Completar la recolección.", PACKING: "Registrar el empaque y marcarlo listo.",
        READY: "Despachar cuando el pedido esté listo.", DISPATCHED: "Pedido ya despachado.", CANCELLED: "Pick & Pack cancelado." }[pick.status]);
      const active = order.status !== "CANCELLED" && order.status !== "DISPATCHED" && order.status !== "DRAFT";
      const unassigned = order.fulfillment === "TO_PRODUCE" && order.lines.some((line) => !line.productionOrder);
      return { order: order.number, status: order.status, fulfillment: order.fulfillment,
        pickPack: pick ? { number: pick.number, status: pick.status } : null,
        nextStep: active && order.status === "READY" && pick?.status === "READY" ? "Despachar el pedido."
          : active && unassigned ? "Asignar las líneas pendientes a producción."
          : active && order.status !== "IN_PRODUCTION" && pickStep ? pickStep : nextStep,
        lines: order.lines.map((line) => ({
          sku: line.productVariant.sku, size: line.productVariant.size.code, requested: line.quantity.toString(), production: line.productionOrder,
          picked: decimal(line.pickPackLine?.pickedQuantity).toString(), packed: decimal(line.pickPackLine?.packedQuantity).toString(),
          pendingToPack: Decimal.max(0, decimal(line.quantity).sub(decimal(line.pickPackLine?.packedQuantity))).toString(),
        })),
      };
    }
    if (order.status !== "READY" || pick?.status !== "READY") return failure(`El pedido ${order.number} necesita estar listo y completar Pick & Pack antes de despacharse.`);
    if (!pick.warehouse.active) return failure("El almacén de Pick & Pack ya no está activo.");
    if (!order.lines.some((line) => decimal(line.pickPackLine?.packedQuantity).gt(0))) return failure("El pedido no tiene cantidades empacadas para despachar.");
    const balances = await db.stockBalance.findMany({ where: { warehouseId: pick.warehouseId, lotId: null, itemId: { in: order.lines.map((line) => line.productVariant.inventoryItemId) } } });
    const unavailable = order.lines.filter((line) => {
      const balance = balances.find((entry) => entry.itemId === line.productVariant.inventoryItemId);
      return !balance || decimal(balance.onHandQuantity).lt(decimal(line.pickPackLine?.packedQuantity))
        || (order.fulfillment === "FROM_STOCK" && decimal(balance.reservedQuantity).lt(decimal(line.quantity)));
    });
    if (unavailable.length) return failure(`Saldo insuficiente para despachar: ${unavailable.map((line) => line.productVariant.sku).join(", ")}.`);
    return preview({ id: order.id, number: order.number, action: "dispatch", warehouse: `${pick.warehouse.code} · ${pick.warehouse.name}`,
      lines: order.lines.map((line) => ({ label: line.productVariant.sku, detail: `${decimal(line.pickPackLine?.packedQuantity)} pares empacados` })),
    }, [order.updatedAt, pick.updatedAt, pick.id]);
  }

  const matches = await db.productionOrder.findMany({
    where: filter, take: 5, orderBy: { number: "desc" },
    include: {
      warehouse: { select: { code: true, name: true, active: true } },
      materials: { orderBy: { id: "asc" }, include: { item: { select: { code: true, name: true, unit: { select: { code: true } } } } } },
      outputItem: { select: { code: true, unit: { select: { code: true } } } },
    },
  });
  if (matches.length !== 1) return failure(matches.length ? `Indica el código completo de la orden: ${matches.map((item) => item.number).join(", ")}.` : "No encontré la orden de producción.");
  const order = matches[0];
  const warehouse = `${order.warehouse.code} · ${order.warehouse.name}`;
  const base = { id: order.id, number: order.number, warehouse };
  if (name === "check_production_materials" || action === "release" || action === "start") {
    const [balances, reservations] = await Promise.all([
      db.stockBalance.findMany({ where: { warehouseId: order.warehouseId, lotId: null, itemId: { in: order.materials.map((material) => material.itemId) } } }),
      order.status === "RELEASED" ? db.stockReservation.findMany({ where: { warehouseId: order.warehouseId, referenceType: "PRODUCTION_ORDER", referenceId: order.id, active: true } }) : [],
    ]);
    const materials = order.materials.map((material) => {
      const balance = balances.find((entry) => entry.itemId === material.itemId);
      const onHand = decimal(balance?.onHandQuantity);
      const available = Decimal.max(0, onHand.sub(decimal(balance?.reservedQuantity)));
      const reserved = reservations.filter((entry) => entry.itemId === material.itemId)
        .reduce((sum, entry) => sum.add(decimal(entry.quantity)), new Decimal(0));
      const planned = decimal(material.plannedQuantity);
      return { label: `${material.item.code} · ${material.item.name}`, unit: material.item.unit.code, planned,
        available, reserved, missing: Decimal.max(0, planned.sub(available)), startMissing: planned.gt(onHand) || planned.gt(reserved) };
    });
    if (name === "check_production_materials") return { number: order.number, status: order.status, warehouse, hasRecipe: Boolean(order.recipeVersionId),
      materials: materials.map(({ label, unit, planned, available, reserved, missing }) => ({
        label, unit, planned: planned.toString(), available: available.toString(), reservedForOrder: reserved.toString(),
        missingToRelease: order.status === "DRAFT" ? missing.toString() : null,
      })),
    };
    if (!order.warehouse.active) return failure("El almacén ya no está activo.");
    if (action === "release" && (order.status !== "DRAFT" || !order.recipeVersionId)) return failure(order.status !== "DRAFT"
      ? "Solo se puede liberar una orden en borrador." : "Asigna una formulación antes de liberar la orden.");
    if (action === "start" && order.status !== "RELEASED") return failure("Libera la orden antes de iniciarla.");
    const missing = materials.filter((item) => action === "release" ? item.missing.gt(0) : item.startMissing);
    if (missing.length) return failure("Hay materiales sin saldo o reserva suficiente.", ...missing.map((item) =>
      action === "release" ? `${item.label}: faltan ${item.missing} ${item.unit}.` : item.label));
    return preview({ ...base, action: action === "start" ? "start" : "release",
      lines: materials.map((item) => ({ label: item.label, detail: action === "start"
        ? `${item.planned} ${item.unit} a consumir · ${item.reserved} reservados`
        : `${item.planned} ${item.unit} a reservar · ${item.available} disponibles` })),
    }, [order.status, order.warehouseId, order.recipeVersionId, order.secondaryRecipeVersionId]);
  }

  if (order.status !== "IN_PROGRESS") return failure("Solo se puede finalizar una orden en curso.");
  const values = input.data;
  if (!values.waste) return failure("Indica la merma real por código de material, o escribe «sin merma» si fue cero.");
  const wasteMap = new Map<string, string>();
  for (const value of values.waste) {
    const material = order.materials.find((entry) => same(value.material, entry.item.code));
    if (!material || wasteMap.has(material.id) || decimal(value.quantity).gt(decimal(material.consumedQuantity))) {
      return failure(`Revisa la merma de ${value.material}: debe identificar un material de la orden, aparecer una vez y no superar lo consumido.`);
    }
    wasteMap.set(material.id, value.quantity);
  }
  const waste = order.materials.map((material) => ({ productionMaterialId: material.id, quantity: wasteMap.get(material.id) ?? "0" }));
  const lines: AiInventoryAction["lines"] = [];
  let outputs: Output[] | undefined;
  let producedQuantity: string | undefined;
  if (order.targetType === "INTERMEDIATE") {
    producedQuantity = values.producedQuantity;
    if (values.outputs?.length || !producedQuantity || !decimal(producedQuantity).gt(0) || decimal(producedQuantity).gt(decimal(order.plannedQuantity))) {
      return failure("Indica la cantidad real del insumo elaborado, mayor que cero y dentro del plan.");
    }
    lines.push({ label: order.outputItem?.code ?? "Insumo elaborado", detail: `${producedQuantity} / ${order.plannedQuantity} ${order.outputItem?.unit.code ?? ""}` });
  } else {
    const itemSchema = z.object({ productVariantId: z.string(), requestedPairs: z.union([z.number(), z.string()]) });
    const program = (Array.isArray(order.sizeProgram) ? order.sizeProgram : []).flatMap((item) => {
      const parsed = itemSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
    const planned = new Map(program.map((entry) => [entry.productVariantId, decimal(entry.requestedPairs)]));
    if (!planned.size && order.productVariantId) planned.set(order.productVariantId, decimal(order.plannedQuantity));
    const variants = await db.productVariant.findMany({
      where: { id: { in: [...planned.keys()] }, active: true, product: { companyId } },
      select: { id: true, sku: true, size: { select: { code: true } } }, orderBy: { sku: "asc" },
    });
    if (!planned.size || variants.length !== planned.size) return failure("Revisa en Producción las variantes activas de la programación.");
    if (!values.outputs || values.producedQuantity !== undefined) return failure(`Indica los pares buenos de cada talla o SKU: ${variants.map((v) => v.sku).join(", ")}.`);
    const outputMap = new Map<string, string>();
    for (const value of values.outputs) {
      const matches = variants.filter((variant) => same(value.variant, variant.sku) || same(value.variant, variant.size.code));
      const variant = matches[0];
      const count = decimal(value.quantity);
      if (matches.length !== 1 || outputMap.has(variant.id) || !count.isInteger() || count.gt(planned.get(variant.id)!)) {
        return failure(`Revisa ${value.variant}: indica un SKU o talla únicos y pares enteros dentro del plan.`);
      }
      outputMap.set(variant.id, value.quantity);
    }
    if (outputMap.size !== variants.length) return failure("Indica los pares buenos para todas las tallas programadas. Usa cero si en alguna no hubo producción buena.");
    const total = [...outputMap.values()].reduce((sum, value) => sum.add(decimal(value)), new Decimal(0));
    if (!total.gt(0) || total.gt(decimal(order.plannedQuantity))) return failure("La cantidad real total debe ser positiva y no superar el plan.");
    outputs = variants.map((variant) => {
      const quantity = outputMap.get(variant.id)!;
      const limit = planned.get(variant.id)!;
      lines.push({ label: variant.sku, detail: `${quantity} / ${limit} pares · diferencia ${limit.sub(quantity)}` });
      return { productVariantId: variant.id, quantity };
    });
  }
  lines.push(...order.materials.map((material) => ({
    label: `Merma · ${material.item.code}`, detail: `${wasteMap.get(material.id) ?? "0"} ${material.item.unit.code}`,
  })));
  return preview({ ...base, action: "complete", lines, completion: values }, [order.status, order.warehouseId, order.outputItemId], { outputs, producedQuantity, waste });
}

export function isInventoryPreview(value: unknown): value is Prepared {
  const result = value as Prepared | undefined;
  return result?.kind === "inventory_action" && Boolean(result.draft);
}
