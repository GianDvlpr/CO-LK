export const footwearSizeGroups = ["CHILD", "YOUTH", "WOMEN", "MEN"] as const;
export type FootwearSizeGroup = typeof footwearSizeGroups[number];
export type ProductSizeGroup = FootwearSizeGroup | "STANDARD";

export const sizeGroupDefinitions: Record<FootwearSizeGroup, {
  label: string;
  prefix: "N" | "J" | "D" | "C";
  minimum: number;
  maximum: number;
}> = {
  CHILD: { label: "Niño", prefix: "N", minimum: 21, maximum: 33 },
  YOUTH: { label: "Juvenil", prefix: "J", minimum: 34, maximum: 37 },
  WOMEN: { label: "Dama", prefix: "D", minimum: 34, maximum: 40 },
  MEN: { label: "Caballero", prefix: "C", minimum: 38, maximum: 43 },
};

export const sizeGroupOptions = footwearSizeGroups.map((value) => ({
  value,
  label: `${sizeGroupDefinitions[value].label} (${sizeGroupDefinitions[value].prefix}${sizeGroupDefinitions[value].minimum}–${sizeGroupDefinitions[value].prefix}${sizeGroupDefinitions[value].maximum})`,
}));

export function sizeGroupLabel(group: ProductSizeGroup) {
  return group === "STANDARD" ? "Estándar / pendiente de clasificar" : sizeGroupDefinitions[group].label;
}

export function buildGroupedSizeCode(group: FootwearSizeGroup, numericValue: number) {
  const definition = sizeGroupDefinitions[group];
  if (!Number.isInteger(numericValue) || numericValue < definition.minimum || numericValue > definition.maximum) {
    throw new Error("SIZE_OUT_OF_GROUP_RANGE");
  }
  return `${definition.prefix}${numericValue}`;
}

export function groupedSizeSortOrder(group: FootwearSizeGroup, numericValue: number) {
  return (footwearSizeGroups.indexOf(group) + 1) * 1000 + numericValue;
}

export function parseGroupedSizeCode(code: string): { group: FootwearSizeGroup; numericValue: number } | null {
  const normalized = code.trim().toUpperCase();
  for (const group of footwearSizeGroups) {
    const definition = sizeGroupDefinitions[group];
    if (!normalized.startsWith(definition.prefix)) continue;
    const numericValue = Number(normalized.slice(definition.prefix.length));
    if (Number.isInteger(numericValue) && numericValue >= definition.minimum && numericValue <= definition.maximum) {
      return { group, numericValue };
    }
  }
  return null;
}
