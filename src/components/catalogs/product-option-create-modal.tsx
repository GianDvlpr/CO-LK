"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Form, Input, InputNumber, Select } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { toast } from "sonner";
import { apiJson } from "@/components/common/quick-create/api";
import { maximumSizeNumber, minimumSizeNumber, sizeGroupOptions, type FootwearSizeGroup } from "@/modules/products/domain/size-groups";

export type ProductOptionType = "SIZE" | "COLOR" | "PLANT_TYPE";

const copy = {
  SIZE: { title: "Nueva talla", action: "Agregar talla", success: "Talla agregada." },
  COLOR: { title: "Nuevo color", action: "Crear color", success: "Color registrado." },
  PLANT_TYPE: { title: "Nuevo tipo de planta", action: "Crear tipo", success: "Tipo de planta registrado." },
};

type OptionForm = { group?: FootwearSizeGroup; numericValue?: number; code?: string; name?: string; hex?: string };

export function ProductOptionCreateModal({ type, group, source, onClose }: {
  type: ProductOptionType;
  group?: FootwearSizeGroup;
  source: "catalogs" | "products";
  onClose: () => void;
}) {
  const [form] = Form.useForm<OptionForm>();
  const queryClient = useQueryClient();
  const size = type === "SIZE";
  const create = useMutation({
    mutationFn: (values: OptionForm) => apiJson(source === "catalogs" ? "/api/v1/catalogs/product-options" : "/api/v1/products/options", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, type }),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["product-options"] });
      toast.success(copy[type].success);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return <Modal className="compact-form-modal" form={form} title={copy[type].title} open onCancel={onClose}
    onOk={() => form.submit()} okText={copy[type].action} confirmLoading={create.isPending} width={620} destroyOnHidden>
    <Form form={form} layout="vertical" initialValues={{ group }} onFinish={(values) => create.mutate(values)}>
      <div className="modal-form-grid modal-form-grid-2">
        {size ? <>
          <Form.Item name="group" label="Grupo" rules={[{ required: true }]}>
            <Select aria-label="Grupo" options={sizeGroupOptions} />
          </Form.Item>
          <Form.Item name="numericValue" label="Número de talla" rules={[
            { required: true },
            { type: "integer", min: minimumSizeNumber, max: maximumSizeNumber, message: "Ingresa un número entero del 1 al 99." },
          ]}>
            <InputNumber min={minimumSizeNumber} max={maximumSizeNumber} precision={0} style={{ width: "100%" }} />
          </Form.Item>
        </> : type === "COLOR" ? <>
          <Form.Item name="code" label="Código" rules={[{ required: true, whitespace: true, max: 30 }]}><Input placeholder="NEG" maxLength={30} /></Form.Item>
          <Form.Item name="name" label="Nombre" rules={[{ required: true, whitespace: true, max: 80 }]}><Input placeholder="Negro" maxLength={80} /></Form.Item>
          <Form.Item name="hex" label="Hexadecimal (opcional)" rules={[{ pattern: /^#[0-9A-Fa-f]{6}$/, message: "Usa el formato #RRGGBB" }]}><Input placeholder="#000000" /></Form.Item>
        </> : <Form.Item className="form-span-all" name="name" label="Nombre del tipo"
          rules={[{ required: true, whitespace: true, max: 80 }, { pattern: /^[^;]+$/, message: "El nombre debe escribirse sin punto y coma." }]}>
          <Input maxLength={80} />
        </Form.Item>}
      </div>
    </Form>
  </Modal>;
}
