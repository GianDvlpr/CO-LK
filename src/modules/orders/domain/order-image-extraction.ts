import { z } from "zod";

export const orderImageExtractionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  customerName: z.string().trim().max(200).nullable(),
  productionReference: z.string().trim().max(100).nullable(),
  rows: z.array(z.object({
    productCode: z.string().trim().max(100).nullable(),
    internalProductCode: z.string().trim().max(100).nullable(),
    material: z.string().trim().max(200).nullable(),
    hasFence: z.boolean().nullable(),
    colorMode: z.enum(["UNICOLOR", "BICOLOR"]).nullable(),
    primaryColor: z.string().trim().max(100).nullable(),
    secondaryColor: z.string().trim().max(100).nullable(),
    sizes: z.array(z.object({ size: z.string().trim().min(1).max(30), quantity: z.coerce.number().positive() })).max(40),
  })).min(1).max(40),
  warnings: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
});

export type ExtractedOrderImage = z.infer<typeof orderImageExtractionSchema>;

export type RegisteredMatrixMatch = {
  status: "MATCHED" | "AMBIGUOUS" | "NOT_FOUND";
  matrixCode: string | null;
  candidates: string[];
  matchedBy: "EXACT" | "NUMERIC" | null;
};

function normalizeMatrixCode(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function matrixNumericPart(value: string) {
  const digits = normalizeMatrixCode(value).replace(/\D/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

export function matchRegisteredMatrixCodes(
  readCodes: Array<string | null | undefined>,
  registeredCodes: string[],
): RegisteredMatrixMatch {
  const catalog = [...new Set(registeredCodes.map((code) => code.trim()).filter(Boolean))];
  const normalizedReads = [...new Set(readCodes.map((code) => normalizeMatrixCode(code ?? "")).filter(Boolean))];
  if (!normalizedReads.length || !catalog.length) {
    return { status: "NOT_FOUND", matrixCode: null, candidates: [], matchedBy: null };
  }

  const exactCandidates = catalog.filter((code) => normalizedReads.includes(normalizeMatrixCode(code)));
  if (exactCandidates.length === 1) {
    return { status: "MATCHED", matrixCode: exactCandidates[0], candidates: exactCandidates, matchedBy: "EXACT" };
  }
  if (exactCandidates.length > 1) {
    return { status: "AMBIGUOUS", matrixCode: null, candidates: exactCandidates, matchedBy: null };
  }

  const numericReads = [...new Set(normalizedReads.map(matrixNumericPart).filter(Boolean))];
  const numericCandidates = catalog.filter((code) => numericReads.includes(matrixNumericPart(code)));
  if (numericCandidates.length === 1) {
    return { status: "MATCHED", matrixCode: numericCandidates[0], candidates: numericCandidates, matchedBy: "NUMERIC" };
  }
  if (numericCandidates.length > 1) {
    return { status: "AMBIGUOUS", matrixCode: null, candidates: numericCandidates, matchedBy: null };
  }
  return { status: "NOT_FOUND", matrixCode: null, candidates: [], matchedBy: null };
}

export type RegisteredCustomer = { id: string; code: string; name: string };
export type RegisteredCustomerMatch = {
  status: "MATCHED" | "AMBIGUOUS" | "NOT_FOUND";
  suggestedCustomerId: string | null;
  candidates: Array<RegisteredCustomer & { score: number }>;
};

function normalizeCustomerName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replaceAll(".", "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function withoutLegalSuffix(value: string) {
  const suffixes = new Set(["SAC", "SA", "EIRL", "SRL", "SAA"]);
  const tokens = value.split(" ");
  while (tokens.length > 1 && suffixes.has(tokens.at(-1) ?? "")) tokens.pop();
  return tokens.join(" ");
}

function levenshteinSimilarity(left: string, right: string) {
  if (left === right) return 1;
  if (!left || !right) return 0;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

function customerNameScore(readName: string, registeredName: string) {
  const read = normalizeCustomerName(readName);
  const registered = normalizeCustomerName(registeredName);
  if (!read || !registered) return 0;
  if (read === registered) return 1;

  const readCore = withoutLegalSuffix(read);
  const registeredCore = withoutLegalSuffix(registered);
  if (readCore === registeredCore) return 0.99;

  const readCompact = readCore.replaceAll(" ", "");
  const registeredCompact = registeredCore.replaceAll(" ", "");
  const shortest = Math.min(readCompact.length, registeredCompact.length);
  if (shortest >= 6 && (readCompact.includes(registeredCompact) || registeredCompact.includes(readCompact))) return 0.94;
  return levenshteinSimilarity(readCompact, registeredCompact);
}

export function matchRegisteredCustomer(readName: string | null, customers: RegisteredCustomer[]): RegisteredCustomerMatch {
  if (!readName?.trim()) return { status: "NOT_FOUND", suggestedCustomerId: null, candidates: [] };
  const ranked = customers
    .map((customer) => ({ ...customer, score: Number(customerNameScore(readName, customer.name).toFixed(3)) }))
    .filter((customer) => customer.score >= 0.55)
    .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, "es"))
    .slice(0, 3);
  const [best, second] = ranked;
  if (!best || best.score < 0.78) return { status: "NOT_FOUND", suggestedCustomerId: null, candidates: ranked };
  if (second && best.score - second.score < 0.06) {
    return { status: "AMBIGUOUS", suggestedCustomerId: null, candidates: ranked };
  }
  return { status: "MATCHED", suggestedCustomerId: best.id, candidates: ranked };
}

export function parseOrderImageExtractionText(text: string) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    throw new Error("ORDER_IMAGE_INVALID_JSON");
  }
}
