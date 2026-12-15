import { describe, expect, it } from "vitest";
import { systemInstructions } from "@/modules/ai-chat/application/system-instructions";

describe("instrucciones de sistema del asistente IA", () => {
  it("incluye la directiva de temas de empresa cuando las preguntas abiertas están restringidas", () => {
    const instructions = systemInstructions(false);

    expect(instructions).toMatch(/relacionadas con LK INNOVACION/i);
    expect(instructions).toMatch(/no la respondas/i);
  });

  it("no incluye la directiva restrictiva cuando el usuario puede hacer preguntas abiertas", () => {
    const instructions = systemInstructions(true);

    expect(instructions).not.toMatch(/no la respondas/i);
  });

  it("mantiene las instrucciones base de LK INNOVACION en ambos modos", () => {
    const instructions = systemInstructions(false);

    expect(instructions).toMatch(/asistente empresarial de LK INNOVACION/i);
    expect(instructions).toMatch(/search_knowledge/i);
  });
});
