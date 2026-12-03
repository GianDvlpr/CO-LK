import "server-only";

import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { Prisma, type PrismaClient, type SaleDocumentType, type SalePaymentMethod } from "@prisma/client";
import { hasValidImageSignature, isAllowedProductImageMimeType, PRODUCT_IMAGE_MAX_BYTES } from "@/lib/cloudinary/image-validation";
import { nextBusinessCode } from "@/lib/database/business-code";
import { readServerEnv } from "@/lib/env/server";
import { readAiProviderConfig } from "@/modules/ai-chat/infrastructure/config";
import { ElectronicBillingClient } from "@/modules/electronic-billing/infrastructure/client";
import { readElectronicBillingConfig } from "@/modules/electronic-billing/infrastructure/config";
import { matchRegisteredCustomer, matchRegisteredMatrixCodes, orderImageExtractionSchema, parseOrderImageExtractionText, type ExtractedOrderImage } from "@/modules/orders/domain/order-image-extraction";
import { sizeGroupLabel } from "@/modules/products/domain/size-groups";

export type OrderImageProvider = "openai" | "anthropic";

export class OrderImageImportError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 422) {
    super(message);
    this.name = "OrderImageImportError";
  }
}

export type { ExtractedOrderImage };

type VisualReference = { bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" | "image/webp"; expected?: unknown };

const extractionPrompt = `Analiza esta foto manuscrita de un pedido de suelas ya fabricadas. Las anotaciones rojas explicativas pueden aparecer en ejemplos, pero no forman parte del pedido y deben ignorarse. Devuelve exclusivamente JSON válido, sin Markdown, con esta estructura:
{"date":"YYYY-MM-DD o null","customerName":"cliente manuscrito o null","productionReference":"referencia OP u otra o null","rows":[{"productCode":"código escrito junto al signo = o null","internalProductCode":"segundo código interno/matriz, sólo si es distinto y visible, o null","material":"descripción completa del material, color, marca y acabado o null","hasFence":true|false|null,"colorMode":"UNICOLOR"|"BICOLOR"|null,"primaryColor":"texto o código o null","secondaryColor":"texto o código o null","sizes":[{"size":"talla escrita literalmente","quantity":numero}]}],"warnings":["dudas de lectura"]}.
  La fecha normalmente está escrita como DD-MM-YYYY. El nombre del cliente y la fecha suelen estar en la cabecera. Debajo aparece el material y luego un código seguido de '='; sobre una línea están las tallas y debajo sus cantidades. Si el material dice claramente negro, marrón u otro color, copia ese dato también en primaryColor. Conserva literalmente tallas agrupadas como 42.43 o 42-43: no repartas una cantidad entre tallas si la hoja no muestra el reparto. Si la hoja solo dice 40, devuelve 40 y no inventes D40 o C40; el sistema determinará Dama o Caballero mediante el producto registrado. Lee los códigos tal como aparecen, conserva todos sus dígitos y ceros y no los completes ni reordenes para forzar una interpretación. Si una letra o un número no es claro, conserva la mejor lectura visible y agrega una advertencia. C2, dos colores o la palabra bicolor significan BICOLOR; si no se indica, usa null, no UNICOLOR. Si no se menciona cerco, usa null. Las cantidades representan pares ya fabricados.`;

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function providerJson(url: string, apiKey: string, body: unknown, headers: Record<string, string>, timeoutMs: number) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new OrderImageImportError("ORDER_IMAGE_PROVIDER_UNAVAILABLE", error instanceof DOMException && error.name === "TimeoutError"
      ? "La IA excedió el tiempo de espera al analizar la imagen."
      : "No se pudo conectar con el proveedor de IA.", 502);
  }
  const raw = await response.text();
  let payload: unknown = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch { payload = null; }
  if (!response.ok) {
    const record = asObject(payload);
    const detail = asObject(record?.error)?.message;
    throw new OrderImageImportError("ORDER_IMAGE_PROVIDER_ERROR", typeof detail === "string" ? `El proveedor rechazó la imagen: ${detail}` : "El proveedor no pudo analizar la imagen.", response.status === 429 ? 429 : 502);
  }
  return asObject(payload);
}

export function getOrderImageProviderOptions() {
  const env = readServerEnv();
  return [
    ...(env.OPENAI_API_KEY ? [{ value: "openai" as const, label: "OpenAI / ChatGPT" }] : []),
    ...(env.ANTHROPIC_API_KEY ? [{ value: "anthropic" as const, label: "Anthropic / Claude" }] : []),
  ];
}

function referenceBlocks(reference?: VisualReference) {
  if (!reference) return [];
  const expected = JSON.stringify(reference.expected ?? {}).slice(0, 10_000);
  return [
    { kind: "text" as const, value: "La primera imagen es un ejemplo privado del formato manuscrito. Úsala sólo para aprender la distribución; no copies sus valores a la nueva foto." },
    { kind: "image" as const, bytes: reference.bytes, mimeType: reference.mimeType },
    { kind: "text" as const, value: `Lectura validada del ejemplo: ${expected}` },
  ];
}

async function readImageWithAi(provider: OrderImageProvider, bytes: Uint8Array, mimeType: string, reference?: VisualReference) {
  const config = readAiProviderConfig(provider, undefined, false);
  if (!config) throw new OrderImageImportError("ORDER_IMAGE_PROVIDER_NOT_CONFIGURED", "El proveedor de IA seleccionado no está configurado.", 503);
  const base64 = Buffer.from(bytes).toString("base64");
  const examples = referenceBlocks(reference);
  let text = "";
  if (provider === "openai") {
    const content = [
      ...examples.map((block) => block.kind === "text"
        ? { type: "input_text", text: block.value }
        : { type: "input_image", image_url: `data:${block.mimeType};base64,${Buffer.from(block.bytes).toString("base64")}` }),
      { type: "input_text", text: `Ahora analiza únicamente la última imagen.\n${extractionPrompt}` },
      { type: "input_image", image_url: `data:${mimeType};base64,${base64}` },
    ];
    const body = await providerJson("https://api.openai.com/v1/responses", config.apiKey, {
      model: config.model,
      store: false,
      max_output_tokens: 2_500,
      input: [{ role: "user", content }],
    }, { authorization: `Bearer ${config.apiKey}` }, config.timeoutMs);
    if (typeof body?.output_text === "string") text = body.output_text;
    if (!text) {
      const output = Array.isArray(body?.output) ? body.output : [];
      text = output.flatMap((item) => {
        const record = asObject(item);
        return Array.isArray(record?.content) ? record.content.flatMap((block) => {
          const content = asObject(block);
          return content?.type === "output_text" && typeof content.text === "string" ? [content.text] : [];
        }) : [];
      }).join("\n");
    }
  } else {
    const content = [
      ...examples.map((block) => block.kind === "text"
        ? { type: "text", text: block.value }
        : { type: "image", source: { type: "base64", media_type: block.mimeType, data: Buffer.from(block.bytes).toString("base64") } }),
      { type: "image", source: { type: "base64", media_type: mimeType, data: base64 } },
      { type: "text", text: `Analiza únicamente la última imagen.\n${extractionPrompt}` },
    ];
    const body = await providerJson("https://api.anthropic.com/v1/messages", config.apiKey, {
      model: config.model,
      max_tokens: 2_500,
      messages: [{ role: "user", content }],
    }, { "x-api-key": config.apiKey, "anthropic-version": "2023-06-01" }, config.timeoutMs);
    const responseContent = Array.isArray(body?.content) ? body.content : [];
    text = responseContent.flatMap((block) => {
      const record = asObject(block);
      return record?.type === "text" && typeof record.text === "string" ? [record.text] : [];
    }).join("\n");
  }
  if (!text.trim()) throw new OrderImageImportError("ORDER_IMAGE_EMPTY_RESPONSE", "La IA no pudo leer contenido de la imagen.", 502);
  let value: unknown;
  try { value = parseOrderImageExtractionText(text); } catch { throw new OrderImageImportError("ORDER_IMAGE_INVALID_RESPONSE", "La IA no devolvió una lectura estructurada válida.", 502); }
  const parsed = orderImageExtractionSchema.safeParse(value);
  if (!parsed.success) throw new OrderImageImportError("ORDER_IMAGE_INVALID_RESPONSE", "La lectura de la IA no cumple el formato esperado. Intenta con una foto más nítida.", 502);
  return parsed.data;
}

function normalize(value: string | null | undefined) {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function loadVisualReference(companyTaxId: string | null): Promise<{ reference?: VisualReference; warning?: string }> {
  if (!companyTaxId) return { warning: "La empresa no tiene RUC configurado para solicitar la referencia visual." };
  try {
    const client = new ElectronicBillingClient(readElectronicBillingConfig(companyTaxId));
    const payload = await client.getOrderImageReference();
    if (!isAllowedProductImageMimeType(payload.content_type)) throw new Error("INVALID_REFERENCE_MIME");
    const bytes = Buffer.from(payload.image_base64, "base64");
    if (!bytes.length || bytes.length > PRODUCT_IMAGE_MAX_BYTES || bytes.length !== payload.size_bytes) throw new Error("INVALID_REFERENCE_SIZE");
    if (!hasValidImageSignature(bytes, payload.content_type)) throw new Error("INVALID_REFERENCE_SIGNATURE");
    if (createHash("sha256").update(bytes).digest("hex") !== payload.sha256.toLowerCase()) throw new Error("INVALID_REFERENCE_HASH");
    return { reference: { bytes, mimeType: payload.content_type, expected: payload.expected } };
  } catch {
    return { warning: "No se pudo cargar la imagen de referencia privada del Ubuntu; la lectura continuará sólo con las reglas del formato." };
  }
}

export async function previewOrderImage(database: PrismaClient, input: { companyId: string; provider: OrderImageProvider; bytes: Uint8Array; mimeType: string }) {
  const [company, variants, customers] = await Promise.all([
    database.company.findUnique({ where: { id: input.companyId }, select: { taxId: true } }),
    database.productVariant.findMany({
      where: { active: true, product: { companyId: input.companyId, active: true } },
      orderBy: { sku: "asc" },
      include: { product: { select: { code: true, matrixCode: true, name: true, sizeGroup: true } }, size: true, color: true, secondaryColor: true },
    }),
    database.customer.findMany({ where: { companyId: input.companyId, active: true }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const visualReference = await loadVisualReference(company?.taxId ?? null);
  const extracted = await readImageWithAi(input.provider, input.bytes, input.mimeType, visualReference.reference);
  const matrixCodes = [...new Set(variants.map((variant) => variant.product.matrixCode))].sort((left, right) => left.localeCompare(right, "es", { numeric: true }));
  const variantOptions = variants.map((variant) => ({
    id: variant.id,
    label: `${variant.sku} · ${variant.product.name} · ${sizeGroupLabel(variant.product.sizeGroup)} ${variant.size.name} · ${variant.color.name}${variant.secondaryColor ? ` / ${variant.secondaryColor.name}` : ""}`,
  }));
  const lines = extracted.rows.flatMap((row, rowIndex) => row.sizes.map((size, sizeIndex) => {
    const productCode = normalize(row.productCode);
    const internal = normalize(row.internalProductCode);
    const matrixMatch = matchRegisteredMatrixCodes([row.internalProductCode, row.productCode], matrixCodes);
    const matrixCandidates = new Set(matrixMatch.candidates.map(normalize));
    const primary = normalize(row.primaryColor);
    const secondary = normalize(row.secondaryColor);
    const requestedSize = normalize(size.size);
    const candidates = variants.filter((variant) => {
      const matrixCode = normalize(variant.product.matrixCode);
      if (matrixCandidates.size && !matrixCandidates.has(matrixCode)) return false;
      if (!matrixCandidates.size && productCode && ![normalize(variant.product.code), matrixCode].includes(productCode)) return false;
      if (!matrixCandidates.size && internal && matrixCode !== internal) return false;
      if (requestedSize && ![normalize(variant.size.code), normalize(variant.size.name)].includes(requestedSize)) return false;
      if (row.colorMode === "UNICOLOR" && variant.secondaryColorId) return false;
      if (row.colorMode === "BICOLOR" && !variant.secondaryColorId) return false;
      if (primary && ![normalize(variant.color.code), normalize(variant.color.name)].includes(primary)) return false;
      if (secondary && !variant.secondaryColor) return false;
      if (secondary && variant.secondaryColor && ![normalize(variant.secondaryColor.code), normalize(variant.secondaryColor.name)].includes(secondary)) return false;
      return true;
    });
    return {
      key: `${rowIndex}-${sizeIndex}`,
      rowIndex,
      productCode: row.productCode,
      internalProductCode: matrixMatch.matrixCode ?? row.internalProductCode,
      material: row.material,
      hasFence: row.hasFence,
      colorMode: row.colorMode,
      primaryColor: row.primaryColor,
      secondaryColor: row.secondaryColor,
      size: size.size,
      quantity: size.quantity,
      productVariantId: candidates.length === 1 ? candidates[0].id : null,
      matchStatus: candidates.length === 1 ? "MATCHED" : candidates.length ? "AMBIGUOUS" : "NOT_FOUND",
    };
  }));
  const customerMatch = matchRegisteredCustomer(extracted.customerName, customers);
  return {
    extracted,
    lines,
    variantOptions,
    suggestedCustomerId: customerMatch.suggestedCustomerId,
    customerMatch,
    referenceUsed: Boolean(visualReference.reference),
    referenceWarning: visualReference.warning ?? null,
  };
}

export type ConfirmOrderImageInput = {
  companyId: string;
  userId: string;
  customerId: string;
  customerBrandId?: string | null;
  requestedAt: Date;
  currencyId: string;
  exchangeRate: Decimal.Value;
  documentType: Extract<SaleDocumentType, "INVOICE" | "RECEIPT">;
  paymentMethod: SalePaymentMethod;
  provider: OrderImageProvider;
  extractedData: unknown;
  lines: { productVariantId: string; fenceItemId?: string | null; toeInsertItemId?: string | null; heelInsertItemId?: string | null; quantity: Decimal.Value; unitPrice: Decimal.Value; sourceRowIndex: number; material: string | null; hasFence: boolean | null; colorMode: "UNICOLOR" | "BICOLOR" | null }[];
  source: { publicId: string; secureUrl: string; fileName: string; mimeType: string; sizeBytes: number };
};

export async function createAlreadyProducedOrderSale(database: PrismaClient, command: ConfirmOrderImageInput) {
  const grouped = new Map<string, { quantity: Decimal; unitPrice: Decimal; fenceItemId: string | null; toeInsertItemId: string | null; heelInsertItemId: string | null }>();
  for (const line of command.lines) {
    const quantity = new Decimal(line.quantity);
    const unitPrice = new Decimal(line.unitPrice);
    if (!quantity.greaterThan(0) || unitPrice.isNegative()) throw new OrderImageImportError("ORDER_IMAGE_INVALID_LINES", "Las cantidades deben ser positivas y los precios no pueden ser negativos.");
    const current = grouped.get(line.productVariantId);
    if (current && !current.unitPrice.equals(unitPrice)) throw new OrderImageImportError("ORDER_IMAGE_PRICE_CONFLICT", "Una misma variante no puede tener precios diferentes.");
    const components = { fenceItemId: line.fenceItemId ?? null, toeInsertItemId: line.toeInsertItemId ?? null, heelInsertItemId: line.heelInsertItemId ?? null };
    if (current && (current.fenceItemId !== components.fenceItemId || current.toeInsertItemId !== components.toeInsertItemId || current.heelInsertItemId !== components.heelInsertItemId)) throw new OrderImageImportError("ORDER_IMAGE_COMPONENT_CONFLICT", "Una misma variante no puede tener adiciones distintas dentro del mismo pedido.");
    grouped.set(line.productVariantId, { quantity: (current?.quantity ?? new Decimal(0)).add(quantity), unitPrice, ...components });
  }
  if (!grouped.size) throw new OrderImageImportError("ORDER_IMAGE_INVALID_LINES", "Confirma al menos una talla fabricada.");
  if (!new Decimal(command.exchangeRate).greaterThan(0)) throw new OrderImageImportError("ORDER_IMAGE_INVALID_EXCHANGE_RATE", "El tipo de cambio debe ser mayor que cero.");
  const extracted = orderImageExtractionSchema.safeParse(command.extractedData);
  if (!extracted.success) throw new OrderImageImportError("ORDER_IMAGE_INVALID_EXTRACTION", "La lectura original de la imagen ya no es válida.");

  return database.$transaction(async (tx) => {
    const requestedComponentIds = [...new Set(command.lines.flatMap((line) => [line.fenceItemId, line.toeInsertItemId, line.heelInsertItemId]).filter((id): id is string => Boolean(id)))];
    const [customer, customerBrand, currency, company, warehouse, variants, components] = await Promise.all([
      tx.customer.findFirst({ where: { id: command.customerId, companyId: command.companyId, active: true } }),
      command.customerBrandId ? tx.customerBrand.findFirst({ where: { id: command.customerBrandId, customerId: command.customerId, active: true, customer: { companyId: command.companyId, active: true } } }) : null,
      tx.currency.findFirst({ where: { id: command.currencyId, companyId: command.companyId } }),
      tx.company.findUnique({ where: { id: command.companyId }, select: { igvRate: true } }),
      tx.warehouse.findFirst({ where: { companyId: command.companyId, active: true }, orderBy: [{ code: "asc" }, { name: "asc" }] }),
      tx.productVariant.findMany({ where: { id: { in: [...grouped.keys()] }, active: true, product: { companyId: command.companyId, active: true } } }),
      tx.inventoryItem.findMany({ where: { id: { in: requestedComponentIds }, companyId: command.companyId, active: true, type: "COMPONENT" } }),
    ]);
    if (!customer || (command.customerBrandId && !customerBrand) || !currency || !company || variants.length !== grouped.size || components.length !== requestedComponentIds.length) throw new OrderImageImportError("ORDER_IMAGE_INVALID_REFERENCE", "El cliente, la marca, la moneda, alguna variante o alguna adición ya no está disponible.");
    if (!warehouse) throw new OrderImageImportError("ORDER_IMAGE_NO_WAREHOUSE", "Se necesita un almacén activo para registrar el despacho administrativo.");

    const orderNumber = await nextBusinessCode(tx, command.companyId, "SALES_ORDER", command.requestedAt);
    const materials = command.lines.map((line) => line.material?.trim()).filter((value): value is string => Boolean(value));
    const uniqueMaterials = [...new Set(materials)];
    const orderNotes = [
      "Creado desde foto de producción ya terminada. Despacho administrativo sin reserva ni movimiento de stock.",
      uniqueMaterials.length ? `Material: ${uniqueMaterials.join(" | ")}` : null,
      extracted.data.productionReference ? `Referencia de producción: ${extracted.data.productionReference}` : null,
    ].filter(Boolean).join("\n");
    const order = await tx.salesOrder.create({ data: {
      companyId: command.companyId,
      customerId: customer.id,
      customerBrandId: customerBrand?.id ?? null,
      number: orderNumber,
      status: "DISPATCHED",
      origin: "IMAGE_ALREADY_PRODUCED",
      requestedAt: command.requestedAt,
      notes: orderNotes,
    } });
    await tx.salesOrderLine.createMany({ data: [...grouped].map(([productVariantId, line]) => ({ salesOrderId: order.id, productVariantId, fenceItemId: line.fenceItemId, toeInsertItemId: line.toeInsertItemId, heelInsertItemId: line.heelInsertItemId, quantity: line.quantity, unitPrice: currency.isBase ? line.unitPrice : line.unitPrice.mul(command.exchangeRate).toDecimalPlaces(4) })) });
    const orderLines = await tx.salesOrderLine.findMany({ where: { salesOrderId: order.id } });

    const pickPackNumber = await nextBusinessCode(tx, command.companyId, "PICK_PACK", command.requestedAt);
    const pickPack = await tx.pickPackOrder.create({ data: {
      companyId: command.companyId,
      salesOrderId: order.id,
      warehouseId: warehouse.id,
      number: pickPackNumber,
      status: "DISPATCHED",
      startedAt: command.requestedAt,
      packingStartedAt: command.requestedAt,
      readyAt: command.requestedAt,
      dispatchedAt: command.requestedAt,
      notes: "Despacho administrativo: fabricación previa registrada desde imagen; no afecta existencias.",
      lines: { create: orderLines.map((line) => ({ salesOrderLineId: line.id, requestedQuantity: line.quantity, pickedQuantity: line.quantity, packedQuantity: line.quantity, notes: "Cantidad ya fabricada según hoja validada." })) },
    } });

    const saleNumber = await nextBusinessCode(tx, command.companyId, "SALE", command.requestedAt);
    const sale = await tx.sale.create({ data: {
      companyId: command.companyId,
      customerId: customer.id,
      currencyId: currency.id,
      number: saleNumber,
      status: "DRAFT",
      documentType: command.documentType,
      issueDate: command.requestedAt,
      exchangeRate: currency.isBase ? 1 : new Decimal(command.exchangeRate),
      discountRate: 0,
      taxRate: company.igvRate,
      paymentMethod: command.paymentMethod,
      notes: "Venta en borrador generada desde una hoja de producción. Revisar y emitir el comprobante manualmente.",
      salesOrders: { create: { salesOrderId: order.id } },
      lines: { create: [...grouped].map(([productVariantId, line]) => ({ productVariantId, quantity: line.quantity, unitPrice: line.unitPrice })) },
    } });

    const confirmedData = {
      inventoryBypassed: true,
      reason: "ALREADY_PRODUCED_BEFORE_SYSTEM_REGISTRATION",
      customerId: command.customerId,
      customerBrandId: customerBrand?.id ?? null,
      customerBrandName: customerBrand?.name ?? null,
      customerNameRead: extracted.data.customerName,
      productionReference: extracted.data.productionReference,
      lines: command.lines.map((line) => ({ productVariantId: line.productVariantId, fenceItemId: line.fenceItemId ?? null, toeInsertItemId: line.toeInsertItemId ?? null, heelInsertItemId: line.heelInsertItemId ?? null, quantity: new Decimal(line.quantity).toString(), unitPrice: new Decimal(line.unitPrice).toString(), sourceRowIndex: line.sourceRowIndex, material: line.material, hasFence: line.hasFence, colorMode: line.colorMode })),
    } satisfies Prisma.InputJsonObject;
    const imageImport = await tx.orderImageImport.create({ data: {
      companyId: command.companyId,
      createdById: command.userId,
      salesOrderId: order.id,
      saleId: sale.id,
      provider: command.provider,
      sourceImagePublicId: command.source.publicId,
      sourceImageUrl: command.source.secureUrl,
      sourceFileName: command.source.fileName,
      sourceMimeType: command.source.mimeType,
      sourceSizeBytes: command.source.sizeBytes,
      extractedData: extracted.data as Prisma.InputJsonValue,
      confirmedData,
    } });

    await tx.auditLog.createMany({ data: [
      { companyId: command.companyId, userId: command.userId, module: "orders", entity: "SalesOrder", entityId: order.id, action: "CREATE_FROM_IMAGE", afterData: { number: orderNumber, status: "DISPATCHED", origin: "IMAGE_ALREADY_PRODUCED", customerId: customer.id, customerBrandId: customerBrand?.id ?? null, inventoryBypassed: true } },
      { companyId: command.companyId, userId: command.userId, module: "pick_pack", entity: "PickPackOrder", entityId: pickPack.id, action: "ADMINISTRATIVE_DISPATCH", afterData: { number: pickPackNumber, inventoryBypassed: true } },
      { companyId: command.companyId, userId: command.userId, module: "sales", entity: "Sale", entityId: sale.id, action: "CREATE", afterData: { number: saleNumber, status: "DRAFT", salesOrderIds: [order.id] } },
      { companyId: command.companyId, userId: command.userId, module: "orders", entity: "OrderImageImport", entityId: imageImport.id, action: "CONFIRM", afterData: { provider: command.provider, salesOrderId: order.id, saleId: sale.id } },
    ] });
    await tx.outboxEvent.createMany({ data: [
      { companyId: command.companyId, topic: `private-company-${command.companyId}`, eventName: "order.created-from-image.v1", aggregateId: order.id, payload: { salesOrderId: order.id, status: "DISPATCHED", inventoryBypassed: true } },
      { companyId: command.companyId, topic: `private-company-${command.companyId}`, eventName: "sale.create.v1", aggregateId: sale.id, payload: { saleId: sale.id, status: "DRAFT", salesOrderIds: [order.id] } },
    ] });
    return { order: { id: order.id, number: order.number }, sale: { id: sale.id, number: sale.number }, imageImportId: imageImport.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
