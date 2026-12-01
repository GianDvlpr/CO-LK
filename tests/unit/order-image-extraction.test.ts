import { describe, expect, it } from "vitest";
import { orderImageExtractionSchema, parseOrderImageExtractionText } from "@/modules/orders/domain/order-image-extraction";

describe("lectura estructurada de una hoja de producción", () => {
  it("acepta cliente, fecha, material, código, referencia y cantidades por talla", () => {
    const value = parseOrderImageExtractionText("```json\n{\"date\":\"2026-11-26\",\"customerName\":\"Inversiones Osequitar\",\"productionReference\":\"OP 02-67\",\"rows\":[{\"productCode\":\"V0034\",\"internalProductCode\":null,\"material\":\"Caucho marrón marca Osequitar pintado\",\"hasFence\":null,\"colorMode\":null,\"primaryColor\":\"Marrón\",\"secondaryColor\":null,\"sizes\":[{\"size\":\"38\",\"quantity\":30},{\"size\":\"39\",\"quantity\":30}]}],\"warnings\":[]}\n```");

    const parsed = orderImageExtractionSchema.parse(value);
    expect(parsed.date).toBe("2026-11-26");
    expect(parsed.customerName).toBe("Inversiones Osequitar");
    expect(parsed.rows[0]).toMatchObject({ productCode: "V0034", material: "Caucho marrón marca Osequitar pintado", hasFence: null, colorMode: null });
    expect(parsed.rows[0].sizes).toEqual([{ size: "38", quantity: 30 }, { size: "39", quantity: 30 }]);
  });

  it("rechaza cantidades nulas o negativas", () => {
    const result = orderImageExtractionSchema.safeParse({
      date: null,
      customerName: null,
      productionReference: null,
      rows: [{ productCode: "I0034", internalProductCode: null, material: "Caucho negro", hasFence: null, colorMode: null, primaryColor: null, secondaryColor: null, sizes: [{ size: "40", quantity: 0 }] }],
      warnings: [],
    });
    expect(result.success).toBe(false);
  });

  it("recupera el JSON cuando el proveedor agrega una frase breve", () => {
    expect(parseOrderImageExtractionText("Resultado: {\"date\":null,\"customerName\":null,\"productionReference\":null,\"rows\":[],\"warnings\":[]}"))
      .toEqual({ date: null, customerName: null, productionReference: null, rows: [], warnings: [] });
  });
});
