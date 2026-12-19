"use client";

import { PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, Space } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { useState } from "react";
import { toast } from "sonner";
import { ProductOptionCreateModal, type ProductOptionType } from "@/components/catalogs/product-option-create-modal";
import { ProductPriceFields } from "@/components/products/product-price-fields";
import { PlantTypeField, ProductVariantFields, VariantStockFields, type ProductOptions, type VariantForm } from "@/components/products/product-variant-fields";
import type { ProductPrices } from "@/modules/products/domain/customer-pricing";
import { productMaterialOptions, type ProductMaterial } from "@/modules/products/domain/product-material";
import { buildVariantCombinations, type VariantCombination } from "@/modules/products/domain/variant-combinations";
import { apiJson } from "./api";

type ProductForm = ProductPrices & VariantForm & { matrixCode: string; name: string; description?: string; material?: ProductMaterial; plantTypeIds?: string[] };
export type QuickCreatedProduct = { id: string; code: string; name: string };
type ExistingProduct = { id: string; name: string; unitId?: string; minimumStock?: string; combinations: VariantCombination[] };
type Props = { open: boolean; onCancel: () => void; canCreateOptions?: boolean } & (
  | { product?: undefined; onCreated: (created: QuickCreatedProduct) => void }
  | { product: ExistingProduct; onCreated?: undefined }
);

export function ProductCreateModal({ open, onCancel, onCreated, product, canCreateOptions = true }: Props) {
  const queryClient = useQueryClient();
  const [optionType, setOptionType] = useState<ProductOptionType>();
  const [form] = Form.useForm<ProductForm>();
  const options = useQuery({ queryKey: ["product-options"], queryFn: () => apiJson<ProductOptions>("/api/v1/products/options"), enabled: open });
  const { sizes = [], colors = [], units = [] } = options.data ?? {};
  const save = useMutation({
    mutationFn: async ({ ranges, ...details }: ProductForm) => {
      const variants = buildVariantCombinations(sizes, ranges);
      if (!variants.length) throw new Error("Selecciona al menos una talla y un color.");
      const headers = { "content-type": "application/json" };
      if (product) {
        const { unitId, minimumStock } = details;
        const result = await apiJson<{ created: number; skipped: number }>(`/api/v1/products/${product.id}/variants`, {
          method: "POST", headers, body: JSON.stringify({ unitId, minimumStock, variants }),
        });
        return { kind: "variants", ...result } as const;
      }
      const created = await apiJson<QuickCreatedProduct>("/api/v1/products", {
        method: "POST", headers, body: JSON.stringify({ ...details, variants }),
      });
      return { kind: "product", created } as const;
    },
    onSuccess: async (result) => {
      if (result.kind === "variants") {
        if (!result.created) {
          toast.info("Todas las combinaciones seleccionadas ya existen.");
          await queryClient.invalidateQueries({ queryKey: ["products"] });
          return;
        }
        const created = result.created === 1 ? "Se agregó 1 variante." : `Se agregaron ${result.created} variantes.`;
        const skipped = result.skipped ? ` Se omitieron ${result.skipped} ya registradas.` : "";
        toast.success(created + skipped);
      } else {
        toast.success("Producto y variantes creados.");
      }
      await Promise.all(["products", "inventory", "inventory-options", "recipe-options", "order-options", "quotation-options", "production-options", "product-options"]
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      form.resetFields();
      if (result.kind === "product") onCreated?.(result.created);
      else onCancel();
    },
    onError: (error) => toast.error(error.message),
  });

  return <>
    <Modal className="compact-form-modal" title={product ? `Agregar variantes · ${product.name}` : "Nuevo producto"} open={open}
      onCancel={() => { setOptionType(undefined); form.resetFields(); onCancel(); }} onOk={() => form.submit()} okText={product ? "Agregar variantes" : "Crear producto"}
      confirmLoading={save.isPending} width={1080} destroyOnHidden>
      {options.error ? <Alert type="error" showIcon message={options.error.message} style={{ marginBottom: 16 }} /> : null}
      {options.isSuccess && (!sizes.length || !colors.length) ? <Alert type="warning" showIcon message="Registra al menos una talla y un color antes de generar variantes." style={{ marginBottom: 16 }} /> : null}
      <Form name={product ? "add-product-variants" : "create-product"} form={form} layout="vertical" onFinish={(values) => save.mutate(values)}
        initialValues={{ unitId: product?.unitId, minimumStock: product?.minimumStock ?? "0", ranges: [{}] }}>
        <div className="modal-form-grid modal-form-grid-3">
          {!product ? <>
            <Form.Item name="matrixCode" label="Código de matriz" tooltip="El código del producto y los SKU se generan automáticamente. Ejemplo de SKU: I0034-NEG-ROJ-D39." rules={[{ required: true }]}><Input placeholder="I0034" /></Form.Item>
            <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input /></Form.Item>
            <ProductPriceFields />
            <Form.Item name="material" label="Material" tooltip="Opcional. Se aplicará a todas las variantes del producto terminado."><Select allowClear placeholder="Sin especificar" options={productMaterialOptions} /></Form.Item>
          </> : null}
          <VariantStockFields units={units} />
          {!product ? <PlantTypeField types={options.data?.plantTypes} /> : null}
        </div>
        {!product ? <Form.Item name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item> : null}
        {canCreateOptions ? <Space wrap style={{ marginBottom: 12 }}>
          <Button size="small" icon={<PlusOutlined />} onClick={() => setOptionType("SIZE")}>Nueva talla</Button>
          <Button size="small" icon={<PlusOutlined />} onClick={() => setOptionType("COLOR")}>Nuevo color</Button>
          {!product ? <Button size="small" icon={<PlusOutlined />} onClick={() => setOptionType("PLANT_TYPE")}>Nuevo tipo de planta</Button> : null}
        </Space> : null}
        <ProductVariantFields sizes={sizes} colors={colors} existing={product?.combinations} />
      </Form>
    </Modal>
    {open && optionType ? <ProductOptionCreateModal type={optionType} source="products" onClose={() => setOptionType(undefined)} /> : null}
  </>;
}
