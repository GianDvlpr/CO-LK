export const footwearSizeGroups = ["BABY", "CHILD", "YOUTH", "WOMEN", "MEN"] as const;
export type FootwearSizeGroup = typeof footwearSizeGroups[number];
export type ProductSizeGroup = FootwearSizeGroup | "STANDARD";
export const minimumSizeNumber = 1;
export const maximumSizeNumber = 99;

const sizeGroupDefinitions: Record<FootwearSizeGroup, {
  label: string;
  prefix: "B" | "N" | "J" | "D" | "C";
  sortBase: number;
}> = {
  BABY: { label: "Bebé", prefix: "B", sortBase: 0 },
  CHILD: { label: "Niño", prefix: "N", sortBase: 1000 },
  YOUTH: { label: "Juvenil", prefix: "J", sortBase: 2000 },
  WOMEN: { label: "Dama", prefix: "D", sortBase: 3000 },
  MEN: { label: "Caballero", prefix: "C", sortBase: 4000 },
};

export const sizeGroupOptions = footwearSizeGroups.map((value) => ({
  value,
  label: sizeGroupDefinitions[value].label,
}));

export function sizeGroupLabel(group: ProductSizeGroup) {
  return group === "STANDARD" ? "Estándar / pendiente de clasificar" : sizeGroupDefinitions[group].label;
}

export function buildGroupedSizeCode(group: FootwearSizeGroup, numericValue: number) {
  const definition = sizeGroupDefinitions[group];
  if (!Number.isInteger(numericValue) || numericValue < minimumSizeNumber || numericValue > maximumSizeNumber) {
    throw new Error("SIZE_OUT_OF_GROUP_RANGE");
  }
  return `${definition.prefix}${numericValue}`;
}

export function groupedSizeSortOrder(group: FootwearSizeGroup, numericValue: number) {
  return sizeGroupDefinitions[group].sortBase + numericValue;
}

export function parseGroupedSizeCode(code: string): { group: FootwearSizeGroup; numericValue: number } | null {
  const match = /^([A-Z])([1-9]\d?)$/.exec(code.trim().toUpperCase());
  if (!match) return null;
  for (const group of footwearSizeGroups) {
    if (sizeGroupDefinitions[group].prefix === match[1]) return { group, numericValue: Number(match[2]) };
  }
  return null;
}
