"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Card, Form, Input, InputNumber, Select, Space, Typography } from "antd";
import { TableAction } from "@/components/common/table-action";
import { sizeGroupOptions, type ProductSizeGroup } from "@/modules/products/domain/size-groups";
import type { PlantTypeOption } from "@/modules/products/domain/plant-types";
import { normalizeProductInsertCode, productInsertCodePattern } from "@/modules/products/domain/product-sku";
import { buildVariantCombinations, sizesInRange, variantCombinationKey, type SizeRange, type VariantCombination } from "@/modules/products/domain/variant-combinations";

export type ProductSize = { id: string; code: string; name: string; group: ProductSizeGroup; numericValue?: number | null; _count?: { variants: number } };
export type ProductColor = { id: string; code: string; name: string; hex?: string | null };
export type ProductOptions = {
  sizes: ProductSize[];
  colors: ProductColor[];
  plantTypes: PlantTypeOption[];
  units: { id: string; code: string; name: string; symbol: string }[];
};

export function PlantTypeField({ types }: { types?: PlantTypeOption[] }) {
  return <Form.Item className="form-span-all" name="plantTypeIds" label="Tipos de planta"
    extra="Clasificación del modelo, por ejemplo Casual, Urbano o Vestir.">
    <Select aria-label="Tipos de planta" mode="multiple" allowClear showSearch optionFilterProp="label"
      placeholder="Selecciona uno o varios tipos" options={types?.map(({ id, name }) => ({ value: id, label: name }))} />
  </Form.Item>;
}
export type VariantForm = {
  unitId: string;
  minimumStock: string;
  ranges: Array<SizeRange & { colorIds: string[]; secondaryColorId?: string; insertCode?: string }>;
};

export function VariantStockFields({ units }: { units: ProductOptions["units"] }) {
  return <>
    <Form.Item name="unitId" label="Unidad de stock" rules={[{ required: true }]}>
      <Select aria-label="Unidad de stock" showSearch optionFilterProp="label" options={units.map((unit) => ({ value: unit.id, label: `${unit.code} · ${unit.name}` }))} />
    </Form.Item>
    <Form.Item name="minimumStock" label="Stock mínimo por variante" rules={[
      { required: true },
      { pattern: /^\d{1,12}(?:\.\d{1,6})?$/, message: "Ingresa una cantidad no negativa con hasta seis decimales." },
    ]}>
      <InputNumber stringMode min={0} style={{ width: "100%" }} />
    </Form.Item>
  </>;
}

export function ProductVariantFields({ sizes, colors, existing = [] }: {
  sizes: ProductSize[];
  colors: ProductColor[];
  existing?: VariantCombination[];
}) {
  const form = Form.useFormInstance<VariantForm>();
  const ranges = Form.useWatch("ranges", form);
  const colorOptions = colors.map((color) => ({ value: color.id, label: `${color.code} · ${color.name}` }));
  const combinations = buildVariantCombinations(sizes, ranges ?? []);
  const existingKeys = new Set(existing.map(variantCombinationKey));
  const skipped = combinations.filter((variant) => existingKeys.has(variantCombinationKey(variant))).length;
  const count = combinations.length - skipped;

  return <Form.List name="ranges" rules={[{ validator: async (_, values) => {
    if (!values?.length) throw new Error("Agrega al menos un rango de tallas.");
  } }]}>
    {(fields, { add, remove }, { errors }) => <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
      {fields.map((field) => {
        const range = ranges?.[field.name];
        const groupSizes = sizes.filter((size) => size.group === range?.group && size.numericValue != null);
        const sizeOptions = groupSizes.map((size) => ({ value: size.numericValue!, label: size.code }));
        const selected = range ? sizesInRange(groupSizes, range) : [];
        return <Card
          key={field.key}
          size="small"
          title={range?.group ? sizeGroupOptions.find(({ value }) => value === range.group)?.label : "Rango de tallas"}
          extra={fields.length > 1 ? <TableAction label="Quitar rango" icon={<DeleteOutlined />} onClick={() => remove(field.name)} /> : null}
        >
          <div className="modal-form-grid modal-form-grid-3">
            <Form.Item name={[field.name, "group"]} label="Grupo de tallas" rules={[{ required: true }]}>
              <Select aria-label="Grupo de tallas" options={sizeGroupOptions} onChange={() => {
                form.setFieldValue(["ranges", field.name, "from"], undefined);
                form.setFieldValue(["ranges", field.name, "to"], undefined);
              }} />
            </Form.Item>
            <Form.Item name={[field.name, "from"]} label="Desde" rules={[{ required: true }]}>
              <Select aria-label="Desde" options={sizeOptions} disabled={!sizeOptions.length} onChange={(from) => {
                if (range?.to === undefined || range.to < from) form.setFieldValue(["ranges", field.name, "to"], from);
              }} />
            </Form.Item>
            <Form.Item name={[field.name, "to"]} label="Hasta" rules={[{ required: true }]}>
              <Select aria-label="Hasta" options={sizeOptions.filter(({ value }) => range?.from === undefined || value >= range.from)} disabled={!sizeOptions.length || range?.from === undefined} />
            </Form.Item>
          </div>
          {range?.group && !groupSizes.length ? <Typography.Paragraph type="secondary">Este grupo aún no tiene tallas registradas.</Typography.Paragraph> : null}
          {selected.length ? <Typography.Paragraph type="secondary">Tallas incluidas · {selected.map(({ code }) => code).join(", ")}</Typography.Paragraph> : null}
          <div className="modal-form-grid modal-form-grid-2">
            <Form.Item name={[field.name, "colorIds"]} label="Colores C1" rules={[{ required: true, type: "array", min: 1, message: "Selecciona al menos un color." }]}>
              <Select aria-label="Colores C1" mode="multiple" showSearch optionFilterProp="label" maxTagCount="responsive" options={colorOptions} onChange={(colorIds: string[]) => {
                if (range?.secondaryColorId && colorIds.includes(range.secondaryColorId)) form.setFieldValue(["ranges", field.name, "secondaryColorId"], undefined);
              }} />
            </Form.Item>
            <Form.Item name={[field.name, "secondaryColorId"]} label="Color C2 opcional">
              <Select aria-label="Color C2 opcional" allowClear showSearch optionFilterProp="label" options={colorOptions.map((option) => ({ ...option, disabled: range?.colorIds?.includes(option.value) }))} />
            </Form.Item>
            <Form.Item name={[field.name, "insertCode"]} label="Código de inserto opcional"
              normalize={normalizeProductInsertCode} rules={[{ pattern: productInsertCodePattern, message: "Usa hasta 16 letras o números." }]}>
              <Input maxLength={16} />
            </Form.Item>
          </div>
        </Card>;
      })}
      <Form.ErrorList errors={errors} />
      <Button icon={<PlusOutlined />} onClick={() => add({})}>Agregar rango</Button>
      {combinations.length ? <Typography.Text type="secondary" aria-live="polite">
        {count === 1 ? "Se creará 1 variante." : `Se crearán ${count} variantes.`} {skipped === 1 ? "1 ya existe." : skipped > 1 ? `${skipped} ya existen.` : ""}
      </Typography.Text> : null}
    </Space>}
  </Form.List>;
}
