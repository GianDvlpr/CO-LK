import { describe, expect, it } from "vitest";
import { fillPromptTemplate, promptTemplateVariables, systemPromptTemplates } from "@/modules/ai-chat/application/prompt-templates";

describe("plantillas del chat", () => {
  it("mantiene plantillas principales para cotización, pedido y producción", () => {
    expect(systemPromptTemplates.map((item) => item.id)).toEqual(["system:quotation", "system:order", "system:production", "system:sale", "system:invoice", "system:sender-guide", "system:carrier-guide"]);
    expect(systemPromptTemplates.every((item) => item.system)).toBe(true);
  });

  it("detecta variables únicas en el orden del mensaje", () => {
    expect(promptTemplateVariables("Pedido para {{ cliente }} de {{matriz}} y otra vez {{cliente}}"))
      .toEqual(["cliente", "matriz"]);
  });

  it("reemplaza variables sin modificar el contenido base", () => {
    const original = "Cotización para {{cliente}} de la {{matriz}}";
    expect(fillPromptTemplate(original, { cliente: "Jaguar", matriz: "924" })).toBe("Cotización para Jaguar de la 924");
    expect(original).toBe("Cotización para {{cliente}} de la {{matriz}}");
  });
});
