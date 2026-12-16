import { describe, expect, it } from "vitest";
import { matchRegisteredCustomer, matchRegisteredMatrixCodes, orderImageExtractionSchema, parseOrderImageExtractionText } from "@/modules/orders/domain/order-image-extraction";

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

  it("contrasta el nombre leído con clientes registrados tolerando errores menores y razón social", () => {
    const match = matchRegisteredCustomer("Inversiones Osequitap", [
      { id: "customer-1", code: "CLI-000001", name: "INVERSIONES OSEQUITAR S.A.C." },
      { id: "customer-2", code: "CLI-000002", name: "Calzados Jaguar" },
    ]);

    expect(match.status).toBe("MATCHED");
    expect(match.suggestedCustomerId).toBe("customer-1");
    expect(match.candidates[0]).toMatchObject({ id: "customer-1", code: "CLI-000001" });
  });

  it("no autoselecciona cuando hay clientes registrados indistinguibles", () => {
    const match = matchRegisteredCustomer("Calzados Jaguar", [
      { id: "customer-1", code: "CLI-000001", name: "Calzados Jaguar S.A.C." },
      { id: "customer-2", code: "CLI-000002", name: "Calzados Jaguar E.I.R.L." },
    ]);

    expect(match.status).toBe("AMBIGUOUS");
    expect(match.suggestedCustomerId).toBeNull();
    expect(match.candidates).toHaveLength(2);
  });

  it("exige selección manual cuando el nombre no se parece a ningún cliente", () => {
    const match = matchRegisteredCustomer("Cliente desconocido", [
      { id: "customer-1", code: "CLI-000001", name: "Inversiones Osequitar" },
    ]);

    expect(match.status).toBe("NOT_FOUND");
    expect(match.suggestedCustomerId).toBeNull();
  });

  it("corrige una letra manuscrita confundida cuando los números identifican una sola matriz", () => {
    const match = matchRegisteredMatrixCodes([null, "V0034"], ["Y001", "Y0034", "I0090"]);

    expect(match).toEqual({
      status: "MATCHED",
      matrixCode: "Y0034",
      candidates: ["Y0034"],
      matchedBy: "NUMERIC",
    });
  });

  it("respeta una coincidencia exacta normalizando espacios y separadores", () => {
    const match = matchRegisteredMatrixCodes(["y-001", null], ["Y001", "Y0034"]);

    expect(match).toMatchObject({ status: "MATCHED", matrixCode: "Y001", matchedBy: "EXACT" });
  });

  it("resuelve una matriz abreviada aunque omita letras y ceros iniciales", () => {
    const match = matchRegisteredMatrixCodes(["924"], ["A0924RB", "I0034"]);

    expect(match).toMatchObject({ status: "MATCHED", matrixCode: "A0924RB", matchedBy: "NUMERIC" });
  });

  it("mantiene la selección manual si varias matrices comparten la misma parte numérica", () => {
    const match = matchRegisteredMatrixCodes([null, "U0034"], ["Y0034", "V0034"]);

    expect(match.status).toBe("AMBIGUOUS");
    expect(match.matrixCode).toBeNull();
    expect(match.candidates).toEqual(["Y0034", "V0034"]);
  });
});
