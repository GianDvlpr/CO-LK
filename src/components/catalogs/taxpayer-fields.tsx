"use client";

import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, Space } from "antd";
import { apiJson } from "@/components/common/quick-create/api";
import type { DniLookupResult } from "@/modules/catalogs/application/dni-lookup";
import type { RucLookupResult } from "@/modules/catalogs/application/ruc-lookup";

const locationFields = ["fiscalAddress", "department", "province", "district", "ubigeo"] as const;
const provenanceFields = ["sunatSource", "sunatCheckedAt", "rucStatus", "rucCondition"] as const;

export function TaxpayerFields({ required = false }: { required?: boolean }) {
  const form = Form.useFormInstance();
  const type: "DNI" | "RUC" = Form.useWatch("documentType", form) ?? "RUC";
  const number: string = Form.useWatch("taxId", form) ?? "";
  const length = type === "DNI" ? 8 : 11;
  const lookup = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      apiJson<DniLookupResult | RucLookupResult>(`/api/v1/taxpayers/${key}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [key]: value }),
      }),
  });

  function consult(value: string) {
    const before = form.getFieldsValue(["name", ...locationFields]);
    lookup.mutate({ key: type.toLowerCase(), value }, {
      onSuccess: (result) => {
        if (form.getFieldValue("documentType") !== type || form.getFieldValue("taxId") !== value) return;
        const doc = "dni" in result ? result.dni : result.ruc;
        if (doc !== value) return;
        for (const field of ["name", ...locationFields] as const) {
          if (result[field] && form.getFieldValue(field) === before[field]) form.setFieldValue(field, result[field]);
        }
        form.setFieldsValue({
          sunatSource: result.source, sunatCheckedAt: result.consultedAt,
          rucStatus: "status" in result ? result.status ?? undefined : undefined,
          rucCondition: "condition" in result ? result.condition ?? undefined : undefined,
        });
      },
    });
  }

  function changeDocument(previousComplete: boolean) {
    lookup.reset();
    for (const field of provenanceFields) form.setFieldValue(field, undefined);
    if (previousComplete) {
      for (const field of ["name", ...locationFields]) form.setFieldValue(field, undefined);
    }
  }

  const partial = lookup.data && (!lookup.data.department || !lookup.data.province || !lookup.data.district || !lookup.data.ubigeo);
  return <>
    {provenanceFields.map((field) => <Form.Item name={field} key={field} hidden><Input /></Form.Item>)}
    <div className="catalog-document-grid">
      <Form.Item name="documentType" label="Tipo de documento" rules={[{ required: true }]}>
        <Select options={[{ value: "RUC", label: "RUC" }, { value: "DNI", label: "DNI" }]} onChange={() => {
          changeDocument(Boolean(number));
          form.setFieldValue("taxId", undefined);
        }} />
      </Form.Item>
      <Form.Item label="Número de documento">
        <Space.Compact block>
          <Form.Item name="taxId" noStyle normalize={(v: string) => v.replace(/\D/g, "").slice(0, length)}
            rules={[{ required, message: "Ingresa el número de documento." }, { len: length, message: `Ingresa un ${type} de ${length} dígitos.` }]}>
            <Input aria-label="Número de documento" inputMode="numeric" maxLength={length} onChange={(event) => {
              const value = event.target.value.replace(/\D/g, "").slice(0, length);
              if (value === number) return;
              changeDocument(number.length === length);
              if (value.length === length) consult(value);
            }} />
          </Form.Item>
          <Button loading={lookup.isPending} disabled={number.length !== length} onClick={() => consult(number)}>Consultar {type}</Button>
        </Space.Compact>
      </Form.Item>
    </div>
    {lookup.error && <Alert showIcon type="warning" message={lookup.error.message} description="Puedes completar los datos manualmente." />}
    {partial && <Alert showIcon type="info" message="La consulta devolvió una ubicación incompleta. Completa los campos que falten." />}
    <Form.Item name="name" label={type === "DNI" ? "Nombre completo" : "Nombre o razón social"} rules={[{ required: true }]}><Input maxLength={150} /></Form.Item>
    <Form.Item name="fiscalAddress" label="Dirección fiscal"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
    <div className="catalog-location-grid">
      <Form.Item name="department" label="Departamento"><Input maxLength={100} /></Form.Item>
      <Form.Item name="province" label="Provincia"><Input maxLength={100} /></Form.Item>
      <Form.Item name="district" label="Distrito"><Input maxLength={100} /></Form.Item>
      <Form.Item name="ubigeo" label="Ubigeo"><Input inputMode="numeric" maxLength={6} /></Form.Item>
    </div>
  </>;
}
