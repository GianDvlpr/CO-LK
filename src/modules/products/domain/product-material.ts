export const componentMaterials = ["EXP", "TR", "PU", "EVA"] as const;
export const productMaterials = [...componentMaterials, "RB"] as const;

export type ProductMaterial = typeof productMaterials[number];

export function normalizeMaterialCode<T extends string>(value: T): Exclude<T, "PVC"> | "EXP" {
  return value === "PVC" ? "EXP" : value as Exclude<T, "PVC">;
}

export function materialLabel(value: string) {
  return normalizeMaterialCode(value) === "EXP" ? "Exp" : value;
}

export const componentMaterialOptions = componentMaterials.map((value) => ({
  value,
  label: materialLabel(value),
}));

export const productMaterialOptions = productMaterials.map((value) => ({
  value,
  label: materialLabel(value),
}));

export function isProductMaterial(value: string): value is ProductMaterial {
  return productMaterials.some((material) => material === value);
}
