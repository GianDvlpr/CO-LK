import { describe, expect, it } from "vitest";
import { functionalKnowledgeStats, searchFunctionalKnowledge } from "@/modules/ai-chat/application/knowledge-search";

describe("índice funcional del asistente", () => {
  it("recupera reglas vigentes de producción con su fuente", () => {
    const results = searchFunctionalKnowledge("¿Cómo se registra la merma real al finalizar producción?", 5);

    expect(results.length).toBeGreaterThan(0);
    expect(results.some((result) => result.source === "docs/ai/DOMAIN_RULES.md")).toBe(true);
    expect(results.map((result) => result.content).join(" ")).toMatch(/merma real/i);
  });

  it("recupera documentación de facturación electrónica", () => {
    const results = searchFunctionalKnowledge("diferencia guía remitente y transportista", 5);

    expect(results.some((result) => result.source === "docs/ELECTRONIC_BILLING.md")).toBe(true);
  });

  it("excluye documentos históricos de fase 0", () => {
    const stats = functionalKnowledgeStats();

    expect(stats.chunks).toBeGreaterThan(0);
    expect(stats.sources.every((source) => !source.startsWith("docs/phase-0/"))).toBe(true);
  });
});
