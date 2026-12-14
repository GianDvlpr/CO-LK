import Decimal from "decimal.js";

export const QUANTITY_PRECISION = 3;
export const UNIT_COST_PRECISION = 3;
export const UNIT_PRICE_PRECISION = 5;
export const MONEY_PRECISION = 2;
export const PERCENTAGE_PRECISION = 2;

function trimFraction(value: string) {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

export function formatDecimal(value: Decimal.Value, maximumFractionDigits: number) {
  return trimFraction(new Decimal(value).toDecimalPlaces(maximumFractionDigits).toFixed(maximumFractionDigits));
}

export function formatQuantity(value: Decimal.Value) {
  return formatDecimal(value, QUANTITY_PRECISION);
}

export function formatUnitCost(value: Decimal.Value) {
  return formatDecimal(value, UNIT_COST_PRECISION);
}

export function formatUnitPrice(value: Decimal.Value) {
  return new Decimal(value).toDecimalPlaces(UNIT_PRICE_PRECISION).toFixed(UNIT_PRICE_PRECISION);
}

export function formatRate(value: Decimal.Value) {
  return formatDecimal(value, UNIT_COST_PRECISION);
}

export function formatPercentage(value: Decimal.Value) {
  return formatDecimal(value, PERCENTAGE_PRECISION);
}

export function formatMoney(value: Decimal.Value) {
  return new Decimal(value).toDecimalPlaces(MONEY_PRECISION).toFixed(MONEY_PRECISION);
}
