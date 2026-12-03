export function taxpayerLocation(data: Record<string, unknown>) {
  const text = (value: unknown) => typeof value === "string" && value.trim() && value.trim() !== "-" ? value.trim() : null;
  const code = text(data.ubigeo);
  return {
    fiscalAddress: text(data.direccion),
    ubigeo: code && /^\d{6}$/.test(code) ? code : null,
    department: text(data.departamento),
    province: text(data.provincia),
    district: text(data.distrito),
  };
}

export type TaxpayerLocation = ReturnType<typeof taxpayerLocation>;
