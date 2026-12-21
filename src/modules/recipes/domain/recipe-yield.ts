import Decimal from "decimal.js";

type YieldIngredient = { name?: string; unit?: string; quantity: Decimal.Value };

export function suggestInventoryRecipeYield(ingredients: YieldIngredient[], outputUnit?: string) {
  const counted = ingredients.filter(({ name }) => !/^(?:esencia\s+(?:de\s+)?)?vainilla\b/i.test(name?.trim() ?? ""));
  const units = new Set(counted.map(({ unit }) => unit));
  const [ingredientUnit] = units;
  const hasUnitMismatch = units.size > 1 || Boolean(ingredientUnit && outputUnit && ingredientUnit !== outputUnit);
  const quantity = ingredientUnit && !hasUnitMismatch
    ? counted.reduce((sum, ingredient) => sum.add(ingredient.quantity), new Decimal(0))
    : undefined;

  return { quantity, hasUnitMismatch, excludesVanilla: counted.length < ingredients.length };
}
