export const footwearSizeGroups = ["CHILD", "YOUTH", "WOMEN", "MEN"] as const;
export type FootwearSizeGroup = typeof footwearSizeGroups[number];
export type ProductSizeGroup = FootwearSizeGroup | "STANDARD";
export const minimumSizeNumber = 1;
export const maximumSizeNumber = 99;

const sizeGroupDefinitions: Record<FootwearSizeGroup, {
  label: string;
  prefix: "N" | "J" | "D" | "C";
}> = {
  CHILD: { label: "Niño", prefix: "N" },
  YOUTH: { label: "Juvenil", prefix: "J" },
  WOMEN: { label: "Dama", prefix: "D" },
  MEN: { label: "Caballero", prefix: "C" },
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
  return (footwearSizeGroups.indexOf(group) + 1) * 1000 + numericValue;
}

export function parseGroupedSizeCode(code: string): { group: FootwearSizeGroup; numericValue: number } | null {
  const match = /^([NJDC])([1-9]\d?)$/.exec(code.trim().toUpperCase());
  if (!match) return null;
  for (const group of footwearSizeGroups) {
    if (sizeGroupDefinitions[group].prefix === match[1]) return { group, numericValue: Number(match[2]) };
  }
  return null;
}
