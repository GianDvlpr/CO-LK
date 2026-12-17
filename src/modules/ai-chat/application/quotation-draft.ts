import type { PrismaClient } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { matchRegisteredCustomer, matchRegisteredMatrixCodes } from "@/modules/orders/domain/order-image-extraction";
import { customerTiers, suggestedPrice, tierLabels, validPrice } from "@/modules/products/domain/customer-pricing";
import { quotationTotals } from "@/modules/quotations/domain/quotation-calculations";
import type { AiQuotationDraft } from "@/modules/ai-chat/domain/types";

const amount = z.union([z.string().trim().min(1), z.number()]);

function normalizePriceTierInput(value: unknown) {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value !== "string") return value;
  const key = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (key === "WHOLESALE" || key === "MAYORISTA") return "WHOLESALE";
  if (key === "SEMIWHOLESALE" || key === "SEMIMAYORISTA") return "SEMI_WHOLESALE";
  if (key === "RETAIL" || key === "MINORISTA") return "RETAIL";
  return value;
}

const optionalText = (maximum: number) => z.preprocess(
  (value) => value === null || value === "" ? undefined : value,
  z.string().trim().min(1).max(maximum).optional(),
);

function normalizeOptionalUnitPrice(value: unknown) {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "number" && value === 0) return undefined;
  if (typeof value === "string" && /^[+]?0+(?:\.0+)?$/.test(value.trim())) return undefined;
  return value;
}

function explicitUnitPrices(message: string) {
  const prices = new Set<string>();
  const patterns = [
    /\bprecio\s+(?:unitario|por\s+par)\s*(?:(?:neto|sin\s+igv)\s*)?(?:de\s+|[:=]\s*)?(?:(?:S\/\.?|PEN|US\$|USD)\s*)?(\d+(?:[.,]\d{1,5})?)(?!\d|[.,]\d|\s*%)/gi,
    /(?:S\/\.?|\bPEN\b|US\$|\bUSD\b)\s*(\d+(?:[.,]\d{1,5})?)\s*(?:por|el|cada)\s+(?:par|unidad)\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of message.matchAll(pattern)) {
      prices.add(new Decimal(match[1].replace(",", ".")).toString());
    }
  }
  return prices;
}

export const prepareQuotationSchema = z.object({
  customerName: z.string().trim().min(2).max(200),
  matrixCode: z.string().trim().min(1).max(100),
  priceTier: z.preprocess(normalizePriceTierInput, z.enum(customerTiers).optional()),
  currencyCode: optionalText(3),
  validDays: z.preprocess((value) => value === null || value === "" ? undefined : value, z.coerce.number().int().min(1).max(90).default(15)),
  discountRate: z.preprocess((value) => value === null || value === "" ? undefined : value, amount.default(0)),
  lines: z.array(z.object({
    size: z.string().trim().min(1).max(30),
    quantity: amount,
    sku: optionalText(120),
    primaryColor: optionalText(100),
    secondaryColor: optionalText(100),
    unitPrice: z.preprocess(normalizeOptionalUnitPrice, amount.optional()),
  })).min(1).max(100),
});

export type PrepareQuotationInput = z.infer<typeof prepareQuotationSchema>;

export type QuotationPreparationResult = {
  kind: "quotation_preview";
  ready: boolean;
  issues: string[];
  draft?: AiQuotationDraft;
  candidates?: Record<string, unknown>;
  instruction: string;
};

function normalized(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function limaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function invalid(issues: string[], candidates?: Record<string, unknown>): QuotationPreparationResult {
  return {
    kind: "quotation_preview",
    ready: false,
    issues,
    candidates,
    instruction: "Explica los problemas al usuario y solicita únicamente los datos necesarios para resolverlos. No afirmes que existe una cotización creada.",
  };
}

export async function prepareQuotationDraft(database: PrismaClient, companyId: string, rawInput: unknown, userMessage = ""): Promise<QuotationPreparationResult> {
  const input = prepareQuotationSchema.parse(rawInput);
  const allowedPrices = explicitUnitPrices(userMessage);
  const [company, customers, currencies, products] = await Promise.all([
    database.company.findUnique({ where: { id: companyId }, select: { igvRate: true } }),
    database.customer.findMany({
      where: { companyId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true, priceTier: true },
    }),
    database.currency.findMany({
      where: { companyId },
      orderBy: [{ isBase: "desc" }, { code: "asc" }],
      select: { id: true, code: true, symbol: true, isBase: true, exchangeRates: { orderBy: { rateDate: "desc" }, take: 1, select: { rate: true } } },
    }),
    database.product.findMany({
      where: { companyId, active: true },
      select: {
        id: true, code: true, matrixCode: true, name: true,
        wholesalePrice: true, semiWholesalePrice: true, retailPrice: true,
        variants: {
          where: { active: true },
          select: {
            id: true, sku: true,
            size: { select: { code: true, name: true, numericValue: true } },
            color: { select: { code: true, name: true } },
            secondaryColor: { select: { code: true, name: true } },
          },
        },
      },
    }),
  ]);
  if (!company) return invalid(["No se encontró la configuración de la empresa."]);

  const customerMatch = matchRegisteredCustomer(input.customerName, customers);
  if (customerMatch.status !== "MATCHED" || !customerMatch.suggestedCustomerId) {
    return invalid(
      [customerMatch.status === "AMBIGUOUS" ? `El cliente \"${input.customerName}\" coincide con más de un registro.` : `No se encontró un cliente activo que corresponda a \"${input.customerName}\".`],
      { customers: customerMatch.candidates.map(({ id, code, name }) => ({ id, code, name })) },
    );
  }
  const customer = customers.find((item) => item.id === customerMatch.suggestedCustomerId);
  if (!customer) return invalid(["No se pudo resolver el cliente registrado."]);

  const matrixMatch = matchRegisteredMatrixCodes([input.matrixCode], products.map((product) => product.matrixCode));
  if (matrixMatch.status !== "MATCHED" || !matrixMatch.matrixCode) {
    return invalid(
      [matrixMatch.status === "AMBIGUOUS" ? `La matriz \"${input.matrixCode}\" coincide con varios productos.` : `No se encontró una matriz activa para \"${input.matrixCode}\".`],
      { matrices: matrixMatch.candidates },
    );
  }
  const product = products.find((item) => item.matrixCode === matrixMatch.matrixCode);
  if (!product) return invalid(["No se pudo resolver el producto de la matriz indicada."]);

  const requestedCurrency = normalized(input.currencyCode);
  const currency = requestedCurrency
    ? currencies.find((item) => normalized(item.code) === requestedCurrency)
    : currencies.find((item) => item.isBase) ?? currencies[0];
  if (!currency) return invalid([requestedCurrency ? `No existe la moneda ${input.currencyCode?.toUpperCase()} en la empresa.` : "La empresa no tiene una moneda configurada."]);
  const exchangeRate = currency.isBase ? new Decimal(1) : currency.exchangeRates[0]?.rate ? new Decimal(currency.exchangeRates[0].rate.toString()) : null;
  if (!exchangeRate?.gt(0)) return invalid([`La moneda ${currency.code} no tiene un tipo de cambio vigente para calcular los precios.`]);

  const discountRate = new Decimal(input.discountRate);
  if (!discountRate.isFinite() || discountRate.isNegative() || discountRate.gt(100)) return invalid(["El descuento debe estar entre 0 y 100 %."]);

  const issues: string[] = [];
  const resolved = new Map<string, AiQuotationDraft["lines"][number]>();
  for (const line of input.lines) {
    const quantity = new Decimal(line.quantity);
    if (!quantity.isFinite() || !quantity.gt(0)) {
      issues.push(`La cantidad de la talla ${line.size} debe ser mayor que cero.`);
      continue;
    }
    let candidates = product.variants;
    if (line.sku) {
      candidates = candidates.filter((variant) => normalized(variant.sku) === normalized(line.sku));
    } else {
      const requestedSize = normalized(line.size);
      const requestedNumericSize = /^\d+$/.test(requestedSize) ? Number(requestedSize) : null;
      candidates = candidates.filter((variant) =>
        [variant.size.code, variant.size.name].some((value) => normalized(value) === requestedSize)
        || (requestedNumericSize !== null && variant.size.numericValue === requestedNumericSize));
      if (line.primaryColor) candidates = candidates.filter((variant) => [variant.color.code, variant.color.name].some((value) => normalized(value) === normalized(line.primaryColor)));
      if (line.secondaryColor) candidates = candidates.filter((variant) => variant.secondaryColor && [variant.secondaryColor.code, variant.secondaryColor.name].some((value) => normalized(value) === normalized(line.secondaryColor)));
    }
    if (candidates.length !== 1) {
      const detail = candidates.slice(0, 8).map((variant) => `${variant.sku} (${variant.size.name}, ${variant.color.name}${variant.secondaryColor ? ` / ${variant.secondaryColor.name}` : ""})`);
      issues.push(candidates.length
        ? `La talla ${line.size} es ambigua para la matriz ${product.matrixCode}. Indica el SKU o color. Opciones: ${detail.join(", ")}.`
        : `No existe una variante activa de la matriz ${product.matrixCode} para la talla ${line.size}${line.sku ? ` y SKU ${line.sku}` : ""}.`);
      continue;
    }
    const variant = candidates[0];
    const priceTier = input.priceTier ?? customer.priceTier;
    const catalogPrice = suggestedPrice(priceTier, {
      wholesalePrice: product.wholesalePrice?.toString() ?? null,
      semiWholesalePrice: product.semiWholesalePrice?.toString() ?? null,
      retailPrice: product.retailPrice?.toString() ?? null,
    }, exchangeRate);
    const proposedPrice = String(line.unitPrice ?? "").replace(",", ".");
    const manualPrice = validPrice.test(proposedPrice) ? new Decimal(proposedPrice) : null;
    const unitPrice = manualPrice?.gt(0) && allowedPrices.has(manualPrice.toString())
      ? manualPrice
      : catalogPrice === undefined ? null : new Decimal(catalogPrice);
    if (!unitPrice?.isFinite() || !unitPrice.gt(0)) {
      issues.push(`No hay un precio ${tierLabels[priceTier].toLowerCase()} registrado para la matriz ${product.matrixCode}; indica el precio unitario (por ejemplo, “precio unitario S/ 6.50”) o actualiza el producto.`);
      continue;
    }
    const existing = resolved.get(variant.id);
    if (existing) {
      if (!new Decimal(existing.unitPrice).eq(unitPrice)) {
        issues.push(`La variante ${variant.sku} fue repetida con precios distintos.`);
        continue;
      }
      existing.quantity = new Decimal(existing.quantity).add(quantity).toString();
      continue;
    }
    resolved.set(variant.id, {
      productVariantId: variant.id,
      sku: variant.sku,
      size: variant.size.code,
      colors: [variant.color.name, variant.secondaryColor?.name].filter(Boolean).join(" / "),
      quantity: quantity.toString(),
      unitPrice: unitPrice.toFixed(5),
    });
  }
  if (issues.length) return invalid(issues);

  const lines = [...resolved.values()];
  const totals = quotationTotals(lines, discountRate, company.igvRate, exchangeRate);
  const issueDate = limaDate();
  const draft: AiQuotationDraft = {
    customer: { id: customer.id, code: customer.code, name: customer.name },
    currency: { id: currency.id, code: currency.code, symbol: currency.symbol },
    product: { code: product.code, matrixCode: product.matrixCode, name: product.name },
    issueDate,
    validUntil: addDays(issueDate, input.validDays),
    exchangeRate: exchangeRate.toString(),
    discountRate: discountRate.toString(),
    taxRate: company.igvRate.toString(),
    lines,
    totals: { subtotal: totals.subtotal.toFixed(2), tax: totals.tax.toFixed(2), total: totals.total.toFixed(2) },
  };
  return {
    kind: "quotation_preview",
    ready: true,
    issues: [],
    draft,
    instruction: "Presenta esta vista previa de forma breve. Indica que todavía no se creó nada y que el usuario debe usar el botón Confirmar y crear cotización.",
  };
}

export function isReadyQuotationPreparation(value: unknown): value is QuotationPreparationResult & { ready: true; draft: AiQuotationDraft } {
  return Boolean(value && typeof value === "object" && (value as QuotationPreparationResult).kind === "quotation_preview" && (value as QuotationPreparationResult).ready && (value as QuotationPreparationResult).draft);
}
