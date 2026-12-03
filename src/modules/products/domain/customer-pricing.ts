import Decimal from "decimal.js";

export const customerTiers = ["WHOLESALE", "SEMI_WHOLESALE", "RETAIL"] as const;
export type CustomerTier = typeof customerTiers[number];
export const defaultCustomerTier = "SEMI_WHOLESALE" as const;
export const tierLabels = { WHOLESALE: "Mayorista", SEMI_WHOLESALE: "Semimayorista", RETAIL: "Minorista" };
export const tierOptions = customerTiers.map((value) => ({ value, label: tierLabels[value] }));
export const priceFields = { WHOLESALE: "wholesalePrice", SEMI_WHOLESALE: "semiWholesalePrice", RETAIL: "retailPrice" } as const;
export type ProductPrices = Partial<Record<typeof priceFields[CustomerTier], string | null>>;
export const validPrice = /^\d{1,12}(?:\.\d{1,2})?$/;

export function suggestedPrice(tier: CustomerTier | null | undefined, product: ProductPrices | undefined, penPerUnit: Decimal.Value | null | undefined) {
  const price = tier && product?.[priceFields[tier]];
  if (price == null || penPerUnit == null) return undefined;
  const rate = new Decimal(penPerUnit);
  if (!rate.isFinite() || !rate.gt(0)) return undefined;
  return new Decimal(price).div(rate).toDecimalPlaces(2).toNumber();
}
