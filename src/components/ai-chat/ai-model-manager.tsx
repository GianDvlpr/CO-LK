"use client";

import { EditOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, Space, Switch, Table, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import { toast } from "sonner";
import type { AiModelOption, AiProvider } from "@/modules/ai-chat/domain/types";
import { AiModelRating } from "@/components/ai-chat/ai-model-rating";

type ModelItem = {
  id: string;
  provider: AiProvider;
  model: string;
  label: string;
  rating: number;
  active: boolean;
  configured: boolean;
  system: boolean;
};
type ModelsResponse = { items: ModelItem[]; options: AiModelOption[] };
type ModelForm = Pick<ModelItem, "provider" | "model" | "label" | "active">;

const providerLabels: Record<AiProvider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  nvidia: "NVIDIA Build",
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

export function AiModelManager({ open, onClose, onModelsChange }: {
  open: boolean;
  onClose: () => void;
  onModelsChange: (models: AiModelOption[]) => void;
}) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<ModelForm>();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ModelItem>();
  const models = useQuery({ queryKey: ["ai-models"], queryFn: () => api<ModelsResponse>("/api/v1/ai-models"), enabled: open });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["ai-models"] });
    const result = await models.refetch();
    if (result.data) onModelsChange(result.data.options);
  };
  const save = useMutation({
    mutationFn: (values: ModelForm) => api("/api/v1/ai-models", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }),
    onSuccess: async () => { toast.success(editing ? "Modelo actualizado." : "Modelo agregado."); setFormOpen(false); setEditing(undefined); form.resetFields(); await refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const toggle = useMutation({
    mutationFn: (item: ModelItem) => api("/api/v1/ai-models", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: item.provider, model: item.model, label: item.label, active: !item.active }) }),
    onSuccess: refresh,
    onError: (error) => toast.error(error.message),
  });

  const openForm = (item?: ModelItem) => {
    setEditing(item);
    form.setFieldsValue(item ? { provider: item.provider, model: item.model, label: item.label, active: item.active } : { provider: "openai", active: true, model: "", label: "" });
    setFormOpen(true);
  };

  const columns: ColumnsType<ModelItem> = [
    { title: "Nombre", dataIndex: "label", render: (value, item) => <Space size={6} wrap><strong>{value}</strong>{item.system ? <Tag>Predeterminado</Tag> : null}</Space> },
    { title: "Proveedor", dataIndex: "provider", width: 140, render: (value: AiProvider) => providerLabels[value] },
    { title: "Modelo", dataIndex: "model", ellipsis: { showTitle: false }, render: (value) => <Typography.Text code ellipsis={{ tooltip: value }}>{value}</Typography.Text> },
    { title: "Capacidad", dataIndex: "rating", width: 130, render: (value) => <AiModelRating rating={value} /> },
    { title: "Conexión", dataIndex: "configured", width: 115, render: (value) => value ? <Tag color="green">Configurada</Tag> : <Tag color="orange">Sin clave</Tag> },
    { title: "Activo", dataIndex: "active", width: 92, render: (_, item) => <Switch checked={item.active} loading={toggle.isPending} aria-label={`${item.active ? "Desactivar" : "Activar"} ${item.label}`} onChange={() => toggle.mutate(item)} /> },
    { title: "", width: 52, render: (_, item) => <Button type="text" icon={<EditOutlined />} aria-label={`Editar ${item.label}`} onClick={() => openForm(item)} /> },
  ];

  return <>
    <Modal className="ai-model-manager" title="Modelos de inteligencia artificial" open={open} onCancel={onClose} footer={null} width={980} destroyOnHidden>
      <div className="ai-model-manager-heading">
        <div><Typography.Title level={5}>Modelos disponibles en el chat</Typography.Title><Typography.Text type="secondary">Las claves se mantienen en el servidor. Aquí solo administras el identificador del modelo y su disponibilidad.</Typography.Text></div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>Agregar modelo</Button>
      </div>
      <Alert type="info" showIcon message="Los modelos NVIDIA continúan siendo exclusivos del superadministrador; los demás modelos activos estarán disponibles para los usuarios autorizados del chat." />
      <Table rowKey="id" loading={models.isLoading} dataSource={models.data?.items ?? []} columns={columns} pagination={{ pageSize: 8 }} scroll={{ x: 950 }} style={{ marginTop: 14 }} />
    </Modal>

    <Modal className="compact-form-modal" width={620} form={form} title={editing ? "Editar modelo" : "Agregar modelo"} open={formOpen} onCancel={() => { setFormOpen(false); setEditing(undefined); form.resetFields(); }} onOk={() => form.submit()} okText={editing ? "Guardar cambios" : "Agregar modelo"} confirmLoading={save.isPending} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
        <Form.Item name="provider" label="Proveedor" rules={[{ required: true }]}><Select disabled={Boolean(editing)} options={Object.entries(providerLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
        <Form.Item name="model" label="Identificador del modelo" rules={[{ required: true }]} tooltip="Debe coincidir exactamente con el identificador aceptado por el proveedor."><Input disabled={Boolean(editing)} maxLength={200} placeholder="Ejemplo: gpt-5-mini" /></Form.Item>
        <Form.Item name="label" label="Nombre visible" rules={[{ required: true }]}><Input maxLength={150} placeholder="Ejemplo: ChatGPT rápido" /></Form.Item>
        <Form.Item name="active" label="Disponibilidad" valuePropName="checked"><Switch checkedChildren="Activo" unCheckedChildren="Inactivo" /></Form.Item>
      </Form>
    </Modal>
  </>;
}
