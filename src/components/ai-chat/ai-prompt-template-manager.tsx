"use client";

import { CopyOutlined, DeleteOutlined, EditOutlined, FileTextOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, List, Space, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { fillPromptTemplate, promptTemplateVariables, type AiPromptTemplateItem } from "@/modules/ai-chat/application/prompt-templates";

type TemplateForm = { name: string; content: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

function variableLabel(value: string) {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function AiPromptTemplateManager({ open, onClose, onUse }: {
  open: boolean;
  onClose: () => void;
  onUse: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [templateForm] = Form.useForm<TemplateForm>();
  const [variablesForm] = Form.useForm<Record<string, string>>();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AiPromptTemplateItem>();
  const [selected, setSelected] = useState<AiPromptTemplateItem>();
  const templates = useQuery({
    queryKey: ["ai-prompt-templates"],
    queryFn: () => api<{ items: AiPromptTemplateItem[] }>("/api/v1/ai-prompt-templates"),
    enabled: open,
  });
  const variables = useMemo(() => selected ? promptTemplateVariables(selected.content) : [], [selected]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["ai-prompt-templates"] });
  const save = useMutation({
    mutationFn: (values: TemplateForm) => api(
      editing && !editing.system ? `/api/v1/ai-prompt-templates/${editing.id}` : "/api/v1/ai-prompt-templates",
      { method: editing && !editing.system ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) },
    ),
    onSuccess: async () => {
      toast.success(editing && !editing.system ? "Plantilla actualizada." : "Copia personal creada.");
      setEditorOpen(false);
      setEditing(undefined);
      templateForm.resetFields();
      await refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (item: AiPromptTemplateItem) => api(`/api/v1/ai-prompt-templates/${item.id}`, { method: "DELETE" }),
    onSuccess: async () => { toast.success("Plantilla eliminada."); await refresh(); },
    onError: (error) => toast.error(error.message),
  });

  const openEditor = (item?: AiPromptTemplateItem) => {
    setEditing(item);
    templateForm.setFieldsValue(item
      ? { name: item.system ? `${item.name} · copia` : item.name, content: item.content }
      : { name: "", content: "" });
    setEditorOpen(true);
  };
  const openVariables = (item: AiPromptTemplateItem) => {
    setSelected(item);
    variablesForm.resetFields();
  };
  const insert = (values: Record<string, string>) => {
    if (!selected) return;
    onUse(fillPromptTemplate(selected.content, values));
    setSelected(undefined);
    onClose();
  };

  return <>
    <Modal className="ai-prompt-template-manager" title="Plantillas del chat" open={open} onCancel={onClose} footer={null} width={760} destroyOnHidden>
      <div className="ai-prompt-template-heading">
        <div>
          <Typography.Text strong>Mensajes reutilizables</Typography.Text><br />
          <Typography.Text type="secondary">Las plantillas base están protegidas. Puedes usarlas o crear una copia personal para modificarla.</Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor()}>Nueva plantilla</Button>
      </div>
      <Alert type="info" showIcon message="Usa variables entre llaves dobles, por ejemplo {{cliente}}, {{matriz}} o {{cantidades}}." />
      <List
        className="ai-prompt-template-list"
        loading={templates.isLoading}
        dataSource={templates.data?.items ?? []}
        locale={{ emptyText: "Aún no tienes plantillas disponibles" }}
        renderItem={(item) => <List.Item actions={[
          <Button key="use" size="small" type="primary" ghost icon={<FileTextOutlined />} onClick={() => openVariables(item)}>Usar</Button>,
          <Button key="edit" size="small" icon={item.system ? <CopyOutlined /> : <EditOutlined />} onClick={() => openEditor(item)}>{item.system ? "Crear copia" : "Editar"}</Button>,
          ...(!item.system ? [<Button key="delete" size="small" danger icon={<DeleteOutlined />} onClick={() => Modal.confirm({ title: `¿Eliminar ${item.name}?`, content: "Esta acción elimina únicamente tu plantilla personal.", okText: "Eliminar", okButtonProps: { danger: true }, onOk: () => remove.mutateAsync(item) })}>Eliminar</Button>] : []),
        ]}>
          <List.Item.Meta
            title={<Space size={6} wrap><span>{item.name}</span><Tag color={item.system ? "blue" : "purple"}>{item.system ? "Base" : "Mía"}</Tag></Space>}
            description={<Typography.Paragraph ellipsis={{ rows: 2, tooltip: item.content }} style={{ marginBottom: 0 }}>{item.content}</Typography.Paragraph>}
          />
        </List.Item>}
      />
    </Modal>

    <Modal className="compact-form-modal" width={620} form={templateForm} title={editing ? (editing.system ? "Crear copia personal" : "Editar plantilla") : "Nueva plantilla"} open={editorOpen} onCancel={() => { setEditorOpen(false); setEditing(undefined); templateForm.resetFields(); }} onOk={() => templateForm.submit()} okText="Guardar plantilla" confirmLoading={save.isPending} destroyOnHidden>
      <Form form={templateForm} layout="vertical" onFinish={(values) => save.mutate(values)}>
        <Form.Item name="name" label="Nombre" rules={[{ required: true, min: 2 }]}><Input maxLength={120} placeholder="Ejemplo: Pedido semanal Jaguar" /></Form.Item>
        <Form.Item name="content" label="Mensaje" rules={[{ required: true, min: 10 }]} extra="Las variables se pedirán al usar la plantilla y luego podrás editar el mensaje en el chat."><Input.TextArea rows={7} maxLength={4_000} placeholder="Necesito un pedido para {{cliente}}..." /></Form.Item>
      </Form>
    </Modal>

    <Modal className="compact-form-modal" width={620} form={variablesForm} title={selected ? `Completar · ${selected.name}` : "Completar plantilla"} open={Boolean(selected)} onCancel={() => setSelected(undefined)} onOk={() => variablesForm.submit()} okText="Insertar en el chat" destroyOnHidden>
      {variables.length ? <Form form={variablesForm} layout="vertical" onFinish={insert}>
        {variables.map((variable) => <Form.Item key={variable} name={variable} label={variableLabel(variable)} rules={[{ required: true, whitespace: true }]}><Input placeholder={`Escribe ${variableLabel(variable).toLowerCase()}`} /></Form.Item>)}
      </Form> : <Typography.Paragraph>Esta plantilla no tiene variables. Se insertará completa en el cuadro del chat.</Typography.Paragraph>}
      {!variables.length ? <Button type="primary" block onClick={() => insert({})}>Insertar en el chat</Button> : null}
    </Modal>
  </>;
}
