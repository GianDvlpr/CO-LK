import { describe, expect, it } from "vitest";
import { remoteDocumentKind } from "@/modules/electronic-billing/domain/status";

describe("remoteDocumentKind", () => {
  it("clasifica el tipo 31 como guía de remisión transportista", () => {
    expect(remoteDocumentKind("SENDER_GUIDE", { tipo_documento: "31" })).toBe("CARRIER_GUIDE");
  });

  it("conserva el tipo 09 como guía de remisión remitente", () => {
    expect(remoteDocumentKind("SENDER_GUIDE", { tipo_documento: "09" })).toBe("SENDER_GUIDE");
  });

  it("mantiene compatibilidad con respuestas antiguas sin tipo documental", () => {
    expect(remoteDocumentKind("SENDER_GUIDE", {})).toBe("SENDER_GUIDE");
  });
});
