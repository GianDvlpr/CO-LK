// @vitest-environment jsdom
import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form } from "antd";
import { afterEach, expect, it, vi } from "vitest";
import { TaxpayerFields } from "@/components/catalogs/taxpayer-fields";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function showForm(documentType: "DNI" | "RUC") {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  render(createElement(QueryClientProvider, { client: new QueryClient() },
    createElement(Form, { initialValues: { documentType } }, createElement(TaxpayerFields))));
}

it("consulta el RUC completo y muestra los cuatro campos de ubicación", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: {
    ruc: "20131312955", name: "Empresa de prueba", department: "Amazonas", province: "Chachapoyas", district: "Chachapoyas",
    ubigeo: "010101", source: "SUNAT_API", consultedAt: "2026-12-03T12:00:00Z",
  } }));
  vi.stubGlobal("fetch", fetchMock);
  showForm("RUC");
  const input = screen.getByLabelText("Número de documento");
  fireEvent.change(input, { target: { value: "20131" } });
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "20131312955" } });
  await screen.findByDisplayValue("010101");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect((screen.getByLabelText("Departamento") as HTMLInputElement).value).toBe("Amazonas");
  expect((screen.getByLabelText("Provincia") as HTMLInputElement).value).toBe("Chachapoyas");
  expect((screen.getByLabelText("Distrito") as HTMLInputElement).value).toBe("Chachapoyas");
});

it("conserva la ubicación manual si la consulta DNI devuelve solo el nombre", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: {
    dni: "00000001", name: "Persona de prueba", source: "APIS.NET.PE", consultedAt: "2026-12-03T12:00:00Z",
  } })));
  showForm("DNI");
  const field = screen.getByLabelText("Departamento") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "Cusco" } });
  fireEvent.change(screen.getByLabelText("Número de documento"), { target: { value: "00000001" } });
  await screen.findByDisplayValue("Persona de prueba");
  await waitFor(() => expect(screen.getByText(/ubicación incompleta/)).toBeTruthy());
  expect(field.value).toBe("Cusco");
});
