export function commercialNumberFilter(prefix: "PED" | "COT" | "OP", reference: string) {
  const match = /^(PED|COT|OP)-(\d{4})-(\d{1,12})$/i.exec(reference);
  if (match && match[1].toUpperCase() !== prefix) return undefined;
  const digits = match?.[3] ?? reference;
  if (!/^\d{1,12}$/.test(digits)) return undefined;
  const serial = digits.replace(/^0+(?=\d)/, "").padStart(6, "0");
  return match ? `${prefix}-${match[2]}-${serial}` : { startsWith: `${prefix}-`, endsWith: `-${serial}` };
}
