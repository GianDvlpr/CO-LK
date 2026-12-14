function segment(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeMatrixCode(value: string) {
  return segment(value);
}

export const productVariantCodePattern = /^[A-Z0-9]{1,16}$/;

export function normalizeVariantCode(value?: string | null) {
  return value?.trim().toUpperCase() || undefined;
}

export function buildProductSku(input: { matrixCode: string; primaryColorCode: string; secondaryColorCode?: string | null; sizeCode: string; insertCode?: string | null; heelPolished?: boolean; presentationCode?: string | null }) {
  const insertCode = normalizeVariantCode(input.insertCode);
  const presentationCode = normalizeVariantCode(input.presentationCode);
  return [input.matrixCode, input.primaryColorCode, input.secondaryColorCode, input.sizeCode, ...(insertCode ? ["INS", insertCode] : []), input.heelPolished ? "PUL" : undefined, ...(presentationCode ? ["PRES", presentationCode] : [])]
    .filter((value): value is string => Boolean(value))
    .map(segment)
    .join("-");
}

export function productVariantColorLabel(primary: string, secondary?: string | null) {
  return secondary ? `${primary} / ${secondary}` : primary;
}
