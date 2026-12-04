"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Form, Input, InputNumber, Modal, Select } from "antd";
import { toast } from "sonner";
import { apiJson } from "@/components/common/quick-create/api";
import { maximumSizeNumber, minimumSizeNumber, sizeGroupOptions, type FootwearSizeGroup } from "@/modules/products/domain/size-groups";

export type ProductOptionType = "SIZE" | "COLOR";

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
      toast.success(size ? "Talla agregada." : "Color registrado.");
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return <Modal title={size ? "Nueva talla" : "Nuevo color"} open onCancel={onClose}
    onOk={() => form.submit()} okText={size ? "Agregar talla" : "Crear color"} confirmLoading={create.isPending} width={620}>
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
        </> : <>
          <Form.Item name="code" label="Código" rules={[{ required: true, whitespace: true, max: 30 }]}><Input placeholder="NEG" maxLength={30} /></Form.Item>
          <Form.Item name="name" label="Nombre" rules={[{ required: true, whitespace: true, max: 80 }]}><Input placeholder="Negro" maxLength={80} /></Form.Item>
          <Form.Item name="hex" label="Hexadecimal (opcional)" rules={[{ pattern: /^#[0-9A-Fa-f]{6}$/, message: "Usa el formato #RRGGBB" }]}><Input placeholder="#000000" /></Form.Item>
        </>}
      </div>
    </Form>
  </Modal>;
}
