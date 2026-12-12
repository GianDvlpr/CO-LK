export type PlantTypeOption = { id: string; name: string };

export function normalizePlantTypeName(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toUpperCase();
}
