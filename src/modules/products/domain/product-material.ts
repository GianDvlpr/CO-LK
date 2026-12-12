export const componentMaterials = ["PVC", "TR", "PU", "EVA"] as const;
export const productMaterials = [...componentMaterials, "RB", "EXP"] as const;

export type ProductMaterial = typeof productMaterials[number];

export const productMaterialOptions = productMaterials.map((value) => ({
  value,
  label: value === "EXP" ? "Expanso (EXP)" : value,
}));

export function isProductMaterial(value: string): value is ProductMaterial {
  return productMaterials.some((material) => material === value);
}
