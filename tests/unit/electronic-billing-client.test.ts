import { describe, expect, it, vi } from "vitest";
import { BillingValidationError } from "@/modules/electronic-billing/application/errors";
import { ElectronicBillingClient } from "@/modules/electronic-billing/infrastructure/client";

const config = {
  baseUrl: "http://127.0.0.1:8000/api/v1",
  apiKey: "key-test",
  apiSecret: "secret-test",
  companyRuc: "20613343769",
  timeoutMs: 5_000,
  series: { invoice: "F004" },
};

const payload = {
  serie: "F004",
  fecha_emision: "2026-11-18",
  tipo_moneda: "PEN",
  forma_pago: "Contado" as const,
  cliente: { tipo_doc: "6" as const, num_doc: "20601234567", razon_social: "CLIENTE SAC" },
  items: [{ descripcion: "SUELA", unidad: "NIU", cantidad: 1, precio_unitario: 118, tip_afe_igv: "10" }],
};

describe("ElectronicBillingClient", () => {
  it("inyecta credenciales e idempotencia sin colocarlas en la URL", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "Creado",
      datos: { id: 10, numero_completo: "F004-1", sunat_status: "enviado" },
    }), { status: 201, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.createInvoice(payload, "sale-123");

    expect(result.numero_completo).toBe("F004-1");
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8000/api/v1/facturas");
    expect(url).not.toContain("key-test");
    expect(init?.headers).toMatchObject({
      "X-Api-Key": "key-test",
      "X-Api-Secret": "secret-test",
      "Idempotency-Key": "sale-123",
    });
  });

  it("no reintenta una validación 422", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "error",
      mensaje: "La serie no existe.",
      errores: { serie: ["Serie inválida"] },
    }), { status: 422, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await expect(client.createInvoice(payload, "sale-456")).rejects.toBeInstanceOf(BillingValidationError);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("reintenta 5xx y conserva la misma clave idempotente", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ estado: "error", mensaje: "Temporal" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        estado: "exito",
        mensaje: "Creado",
        datos: { id: 11, numero_completo: "F004-2", sunat_status: "enviado" },
      }), { status: 201, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await client.createInvoice(payload, "sale-789");

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ "Idempotency-Key": "sale-789" });
    expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({ "Idempotency-Key": "sale-789" });
  });

  it("no reintenta escrituras sin clave idempotente", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "error",
      mensaje: "Error temporal",
    }), { status: 503, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await expect(client.createBranch({ nombre: "Sucursal norte" })).rejects.toMatchObject({ retryable: true });

    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty("Idempotency-Key");
  });

  it("mantiene los reintentos automáticos para lecturas", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ estado: "error", mensaje: "Temporal" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ estado: "exito", mensaje: "OK", datos: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await expect(client.getBranches()).resolves.toEqual([]);

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("sincroniza las series activas usando las credenciales del servidor", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "OK",
      datos: [{ id: 4, tipo: "Factura", tipo_documento: "01", serie: "F004", correlativo: 8, siguiente_numero: "F004-9", sucursal: null, activo: true }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.getSeries();

    expect(result[0]?.siguiente_numero).toBe("F004-9");
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/series");
  });

  it("reenvía un documento por la acción indicada", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito", mensaje: "Enviado", datos: { id: 10, sunat_status: "enviado" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await client.resendDocument("facturas", "10", "reenviar", "retry-10-2");

    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/facturas/10/reenviar");
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
  });

  it("normaliza la respuesta no envuelta de pagos de facturas", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      datos: [{ id: 7, metodo: "transferencia", monto: 120 }], estado_pago: "parcial", monto_pagado: 120, total_documento: 300,
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.getPayments("facturas", "22");

    expect(result.pagos).toEqual([{ id: 7, metodo: "transferencia", monto: 120 }]);
    expect(result.estado_pago).toBe("parcial");
  });

  it("consulta sucursales sin exponer las credenciales en la URL", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ estado: "exito", mensaje: "OK", datos: [] }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await client.getBranches();

    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/sucursales");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ "X-Api-Key": "key-test", "X-Api-Secret": "secret-test" });
  });

  it("consulta el estado oficial CPE con todos los datos requeridos", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "OK",
      datos: { encontrado: true, estado_cp: "1", estado_cp_descripcion: "ACEPTADO", ruc_emisor: config.companyRuc, tipo_doc: "01", serie: "F004", correlativo: 12 },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.consultCpe({ rucEmisor: config.companyRuc, tipoDoc: "01", serie: "F004", correlativo: 12, fechaEmision: "18/11/2026", monto: 118 });

    expect(result.estado_cp_descripcion).toBe("ACEPTADO");
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/consultar-cpe?ruc_emisor=20613343769&tipo_doc=01&serie=F004&correlativo=12&fecha_emision=18%2F11%2F2026&monto=118.00");
  });

  it("normaliza el estado no envuelto del monitor SUNAT", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      sunat: { disponible: true, circuit: "closed", fallas: 0, entorno: "production" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.getSunatMonitor();

    expect(result).toEqual({ disponible: true, circuit: "closed", fallas: 0, entorno: "production" });
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/sunat/estado");
  });

  it("solicita el PDF con el formato y el diseño de impresión indicados", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="F004-12.pdf"',
      },
    }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.downloadArtifact("facturas", "12", "pdf", { formato: "ticket-80", diseno: "comercial" });

    expect(result.contentType).toBe("application/pdf");
    expect(result.fileName).toBe("F004-12.pdf");
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/facturas/12/pdf?formato=ticket-80&diseno=comercial");
  });

  it("omite diseno cuando no se indica y no agrega parámetros a XML o CDR", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1]), { status: 200, headers: { "content-type": "application/pdf" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await client.downloadArtifact("boletas", "7", "pdf", { formato: "a5" });
    await client.downloadArtifact("facturas", "7", "xml");

    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/boletas/7/pdf?formato=a5");
    expect(fetcher.mock.calls[1]?.[0]).toBe("http://127.0.0.1:8000/api/v1/facturas/7/xml");
  });

  it("consulta la empresa para obtener el diseño de PDF predeterminado", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "OK",
      datos: { diseno_pdf: "comercial" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const company = await client.getCompany();

    expect(company.diseno_pdf).toBe("comercial");
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/empresa");
  });

  it("consulta y descarga reportes fiscales con los filtros indicados", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => String(input).includes("formato=pdf")
      ? new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="registro-ventas.pdf"' } })
      : new Response(JSON.stringify({ estado: "exito", mensaje: "OK", datos: { total_documentos: 4 } }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);
    const query = "fecha_desde=2026-11-01&fecha_hasta=2026-11-30&formato=json";

    const report = await client.getFiscalReport("registro-ventas", query);
    const file = await client.downloadFiscalReport("registro-ventas", query.replace("json", "pdf"));

    expect(report.total_documentos).toBe(4);
    expect(file.fileName).toBe("registro-ventas.pdf");
    expect(fetcher.mock.calls[0]?.[0]).toBe(`http://127.0.0.1:8000/api/v1/reportes/registro-ventas?${query}`);
    expect(fetcher.mock.calls[1]?.[0]).toContain("formato=pdf");
  });

  it("archiva documentos con multipart sin fijar manualmente el content-type", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "Guardado",
      datos: { id: "vault-1", source_type: "lkinnova.electronic-document", source_id: "doc-1", artifact_type: "xml", title: "F004-1 · XML", file_name: "F004-1.xml", mime_type: "application/xml", size_bytes: 20, sha256: "a".repeat(64), index_status: "indexed", created_at: "2026-11-28T10:00:00Z", updated_at: "2026-11-28T10:00:00Z" },
    }), { status: 201, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.archiveDocument({
      bytes: new TextEncoder().encode("<Invoice>1</Invoice>").buffer,
      contentType: "application/xml",
      fileName: "F004-1.xml",
      sourceType: "lkinnova.electronic-document",
      sourceId: "doc-1",
      artifactType: "xml",
      title: "F004-1 · XML",
      idempotencyKey: "archive-doc-1-xml",
    });

    expect(result.id).toBe("vault-1");
    const init = fetcher.mock.calls[0]?.[1];
    expect(init?.body).toBeInstanceOf(FormData);
    expect(init?.headers).toMatchObject({ "X-Api-Key": "key-test", "Idempotency-Key": "archive-doc-1-xml" });
    expect(init?.headers).not.toHaveProperty("Content-Type");
  });

  it("busca documentos archivados codificando el texto de consulta", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ estado: "exito", mensaje: "OK", datos: [] }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    await client.searchArchivedDocuments("orden OC-458", 5);

    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/documentos-archivo/buscar?q=orden+OC-458&limit=5");
  });

  it("descarga la referencia visual privada usando las credenciales del servidor", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      estado: "exito",
      mensaje: "OK",
      datos: { content_type: "image/jpeg", size_bytes: 4, sha256: "a".repeat(64), image_base64: "/9j/AA==", expected: { customerName: "Cliente" } },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const client = new ElectronicBillingClient(config, fetcher as typeof fetch, async () => undefined);

    const result = await client.getOrderImageReference();

    expect(result.content_type).toBe("image/jpeg");
    expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/v1/ordenes/imagen-referencia");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ "X-Api-Key": "key-test", "X-Api-Secret": "secret-test" });
  });
});
