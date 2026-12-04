"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Empty, Form, Input, InputNumber, Modal, Select, Space, Tag } from "antd";
import { useState } from "react";
import { toast } from "sonner";
import { apiJson } from "@/components/common/quick-create/api";
import { TableAction } from "@/components/common/table-action";
import { maximumSizeNumber, minimumSizeNumber, sizeGroupOptions, type FootwearSizeGroup } from "@/modules/products/domain/size-groups";
import type { ProductOptions } from "./product-variant-fields";

export function ProductCatalogModal({ mode, onClose, canCreate, canDelete }: {
  mode?: "sizes" | "colors";
  onClose: () => void;
  canCreate: boolean;
  canDelete?: boolean;
}) {
  const queryClient = useQueryClient();
  const [group, setGroup] = useState<FootwearSizeGroup>("MEN");
  const [sizeForm] = Form.useForm<{ numericValue: number }>();
  const [colorForm] = Form.useForm<{ code: string; name: string; hex?: string }>();
  const options = useQuery({ queryKey: ["product-options"], queryFn: () => apiJson<ProductOptions>("/api/v1/products/options"), enabled: Boolean(mode) });
  const save = useMutation({
    mutationFn: (values: { type: "SIZE"; group: FootwearSizeGroup; numericValue: number } | { type: "COLOR"; code: string; name: string; hex?: string }) =>
      apiJson("/api/v1/products/options", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }),
    onSuccess: async (_, values) => {
      await queryClient.invalidateQueries({ queryKey: ["product-options"] });
      if (values.type === "SIZE") {
        sizeForm.resetFields();
        toast.success("Talla agregada al grupo.");
      } else {
        colorForm.resetFields();
        toast.success("Color creado.");
        onClose();
      }
    },
    onError: (error) => toast.error(error.message),
  });
  const deleteSize = useMutation({
    mutationFn: (id: string) => apiJson(`/api/v1/products/options/sizes/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["product-options"] });
      toast.success("Talla eliminada.");
    },
    onError: (error) => toast.error(error.message),
  });
  const sizes = options.data?.sizes.filter((size) => size.group === group) ?? [];

  return <>
    <Modal title="Gestionar tallas" open={mode === "sizes"} onCancel={onClose} footer={<Button onClick={onClose}>Cerrar</Button>} width={620} destroyOnHidden>
      <Space orientation="vertical" style={{ width: "100%" }} size="middle">
        <Select aria-label="Grupo de tallas" value={group} options={sizeGroupOptions} onChange={(value) => {
          setGroup(value);
          sizeForm.resetFields();
        }} style={{ width: "100%" }} />
        {options.error ? <Alert type="error" showIcon message={options.error.message} /> : null}
        {sizes.length ? <Space wrap>{sizes.map((size) => {
          const used = (size._count?.variants ?? 0) > 0;
          return <Space size={1} key={size.id}>
            <Tag style={{ marginInlineEnd: 0 }}>{size.code}</Tag>
            {canDelete ? <TableAction
              label={`Eliminar talla ${size.code}`}
              tooltip={used ? "La talla ya se usa en una variante" : `Eliminar talla ${size.code}`}
              disabled={used}
              loading={deleteSize.isPending && deleteSize.variables === size.id}
              danger
              icon={<DeleteOutlined />}
              onClick={() => Modal.confirm({
                title: `¿Eliminar la talla ${size.code}?`,
                okText: "Eliminar",
                cancelText: "Cancelar",
                okButtonProps: { danger: true },
                onOk: () => deleteSize.mutateAsync(size.id),
              })}
            /> : null}
          </Space>;
        })}</Space> : options.isSuccess ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Este grupo aún no tiene tallas registradas" /> : null}
        {canCreate ? <Form form={sizeForm} layout="vertical" onFinish={({ numericValue }) => save.mutate({ type: "SIZE", group, numericValue })}>
          <Form.Item name="numericValue" label="Número de talla" rules={[
            { required: true },
            { type: "integer", min: minimumSizeNumber, max: maximumSizeNumber, message: "Ingresa un número entero del 1 al 99." },
          ]}>
            <InputNumber min={minimumSizeNumber} max={maximumSizeNumber} precision={0} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit" icon={<PlusOutlined />} loading={save.isPending}>Agregar talla</Button>
        </Form> : null}
      </Space>
    </Modal>
    <Modal title="Nuevo color" open={mode === "colors"} onCancel={onClose} onOk={() => colorForm.submit()} okText="Crear color" confirmLoading={save.isPending} width={640} destroyOnHidden>
      <Form form={colorForm} layout="vertical" onFinish={(values) => save.mutate({ type: "COLOR", ...values })}>
        <div className="modal-form-grid modal-form-grid-2">
          <Form.Item name="code" label="Código" rules={[{ required: true }]}><Input placeholder="NEG" /></Form.Item>
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input placeholder="Negro" /></Form.Item>
          <Form.Item name="hex" label="Hexadecimal (opcional)" rules={[{ pattern: /^#[0-9A-Fa-f]{6}$/, message: "Usa el formato #RRGGBB" }]}><Input placeholder="#000000" /></Form.Item>
        </div>
      </Form>
    </Modal>
  </>;
}
