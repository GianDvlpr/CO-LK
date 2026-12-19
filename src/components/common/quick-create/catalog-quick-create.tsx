"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Form, Input, InputNumber, Select } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { toast } from "sonner";
import { TaxpayerFields } from "@/components/catalogs/taxpayer-fields";
import { defaultCustomerTier, tierOptions, type CustomerTier } from "@/modules/products/domain/customer-pricing";
import { apiJson } from "./api";

export type QuickCreatedCatalog = { priceTier?: CustomerTier | null; id: string; code: string; name: string };

function useCatalogCreate<T>(type: string, dependencies: string[][], successMessage: string, onCreated: (created: QuickCreatedCatalog) => void, onError?: (error: Error) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: T) => apiJson<QuickCreatedCatalog>("/api/v1/catalogs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, ...values }) }),
    onSuccess: async (created) => {
      toast.success(successMessage);
      await Promise.all(dependencies.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      onCreated(created);
    },
    onError: (error) => { toast.error(error.message); onError?.(error); },
  });
}

const invalidations = [["catalogs"], ["warehouse-layout"], ["inventory-options"], ["purchase-options"], ["production-options"], ["recipe-options"], ["order-options"], ["quotation-options"], ["product-options"]];

export function WarehouseQuickCreateModal({ open, onCancel, onCreated }: { open: boolean; onCancel: () => void; onCreated: (created: QuickCreatedCatalog) => void }) {
  const [form] = Form.useForm<{ code: string; name: string }>();
  const create = useCatalogCreate<{ code: string; name: string }>("WAREHOUSE", invalidations, "Almacén creado.", onCreated);
  return <Modal className="compact-form-modal" width={620} form={form} title="Nuevo almacén" open={open} onCancel={() => { form.resetFields(); onCancel(); }} onOk={() => form.submit()} okText="Crear almacén" confirmLoading={create.isPending} destroyOnHidden>
    <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values, { onSuccess: () => form.resetFields() })}>
      <div className="modal-form-grid modal-form-grid-2">
        <Form.Item name="code" label="Código" rules={[{ required: true }]}><Input maxLength={50} placeholder="Ejemplo: SEC-H" /></Form.Item>
        <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input maxLength={150} placeholder="Zona de despacho" /></Form.Item>
      </div>
    </Form>
  </Modal>;
}

export function ContactQuickCreateModal({ kind, open, onCancel, onCreated }: { kind: "SUPPLIER" | "CUSTOMER"; open: boolean; onCancel: () => void; onCreated: (created: QuickCreatedCatalog) => void }) {
  const [form] = Form.useForm<{ priceTier?: CustomerTier; documentType: "DNI" | "RUC"; taxId?: string; name: string }>();
  const create = useCatalogCreate<{ priceTier?: CustomerTier; documentType: "DNI" | "RUC"; taxId?: string; name: string }>(kind, invalidations, kind === "SUPPLIER" ? "Proveedor creado." : "Cliente creado.", onCreated);
  return <Modal className="compact-form-modal" width={720} form={form} title={kind === "SUPPLIER" ? "Nuevo proveedor" : "Nuevo cliente"} open={open} onCancel={() => { form.resetFields(); onCancel(); }} onOk={() => form.submit()} okText={kind === "SUPPLIER" ? "Crear proveedor" : "Crear cliente"} confirmLoading={create.isPending} destroyOnHidden>
    <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values, { onSuccess: () => form.resetFields() })} initialValues={{ documentType: "RUC", priceTier: kind === "CUSTOMER" ? defaultCustomerTier : undefined }}>
      <TaxpayerFields required />
      {kind === "CUSTOMER" && <Form.Item name="priceTier" label="Tipo de cliente"><Select options={tierOptions} /></Form.Item>}
    </Form>
  </Modal>;
}

export function CurrencyQuickCreateModal({ open, onCancel, onCreated }: { open: boolean; onCancel: () => void; onCreated: (created: QuickCreatedCatalog) => void }) {
  const [form] = Form.useForm<{ code: string; name: string; symbol: string }>();
  const create = useCatalogCreate<{ code: string; name: string; symbol: string }>("CURRENCY", invalidations, "Moneda creada.", onCreated);
  return <Modal className="compact-form-modal" width={620} form={form} title="Nueva moneda" open={open} onCancel={() => { form.resetFields(); onCancel(); }} onOk={() => form.submit()} okText="Crear moneda" confirmLoading={create.isPending} destroyOnHidden>
    <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values, { onSuccess: () => form.resetFields() })}>
      <div className="modal-form-grid modal-form-grid-3">
        <Form.Item name="code" label="Código ISO" rules={[{ required: true }, { len: 3, message: "Usa 3 letras." }]}><Input maxLength={3} placeholder="USD" /></Form.Item>
        <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input maxLength={150} placeholder="Dólar estadounidense" /></Form.Item>
        <Form.Item name="symbol" label="Símbolo" rules={[{ required: true }]}><Input maxLength={10} placeholder="$" /></Form.Item>
      </div>
    </Form>
  </Modal>;
}

export function UnitQuickCreateModal({ open, onCancel, onCreated }: { open: boolean; onCancel: () => void; onCreated: (created: QuickCreatedCatalog) => void }) {
  const [form] = Form.useForm<{ code: string; name: string; symbol: string; decimalPlaces: number }>();
  const create = useCatalogCreate<{ code: string; name: string; symbol: string; decimalPlaces: number }>("UNIT", invalidations, "Unidad creada.", onCreated);
  return <Modal className="compact-form-modal" width={720} form={form} title="Nueva unidad" open={open} onCancel={() => { form.resetFields(); onCancel(); }} onOk={() => form.submit()} okText="Crear unidad" confirmLoading={create.isPending} destroyOnHidden>
    <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values, { onSuccess: () => form.resetFields() })} initialValues={{ decimalPlaces: 3 }}>
      <div className="modal-form-grid modal-form-grid-2">
        <Form.Item name="code" label="Código" rules={[{ required: true }]}><Input maxLength={50} placeholder="KG" /></Form.Item>
        <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input maxLength={150} placeholder="Kilogramo" /></Form.Item>
        <Form.Item name="symbol" label="Símbolo" rules={[{ required: true }]}><Input maxLength={20} placeholder="kg" /></Form.Item>
        <Form.Item name="decimalPlaces" label="Decimales" rules={[{ required: true }]}><InputNumber min={0} max={6} precision={0} style={{ width: "100%" }} /></Form.Item>
      </div>
    </Form>
  </Modal>;
}
