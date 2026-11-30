import { describe, expect, it } from "vitest";
import { formatMoney, formatPercentage, formatQuantity, formatRate, formatUnitCost } from "@/lib/format/number";

describe("formato numérico visible", () => {
  it("muestra cantidades con hasta tres decimales y sin ceros sobrantes", () => {
    expect(formatQuantity("9.100000")).toBe("9.1");
    expect(formatQuantity("0.125000")).toBe("0.125");
    expect(formatQuantity("12.000000")).toBe("12");
  });

  it("redondea costos unitarios y tasas solo para presentación", () => {
    expect(formatUnitCost("6.536504")).toBe("6.537");
    expect(formatRate("3.781250")).toBe("3.781");
  });

  it("mantiene dos decimales para dinero y hasta dos para porcentajes", () => {
    expect(formatMoney("25.5")).toBe("25.50");
    expect(formatPercentage("18.0000")).toBe("18");
    expect(formatPercentage("2.555")).toBe("2.56");
  });
});
