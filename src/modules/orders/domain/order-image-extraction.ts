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
