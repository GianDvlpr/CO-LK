"use client";

import { EditOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, Space, Switch } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import { toast } from "sonner";
import { AppModal as Modal } from "@/components/common/app-modal";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import { matchesSearch } from "@/components/common/table-search";
import { TableAction } from "@/components/common/table-action";
import { guideDriverDocumentTypes, type GuideDriverOption, type GuideTransportCatalog, type GuideVehicleOption } from "@/modules/catalogs/domain/guide-transport";

type TransportRow = GuideVehicleOption | GuideDriverOption;
const endpoint = "/api/v1/catalogs/guide-transport";
const required = [{ required: true, message: "Completa este campo." }];

async function transportRequest<T>(options?: RequestInit, query = ""): Promise<T> {
  const response = await fetch(`${endpoint}${query}`, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "No se pudieron consultar o guardar los datos de transporte.");
  return result.data;
}

export function useGuideTransportOptions() {
  return useQuery({ queryKey: ["guide-transport", "options"], queryFn: () => transportRequest<GuideTransportCatalog>(undefined, "?options=1") });
}

export function GuideTransportCatalogTab({ kind, canManage, search, status }: {
  kind: "vehicle" | "driver";
  canManage: boolean;
  search: string;
  status: "ACTIVE" | "INACTIVE" | "ALL";
}) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const [editing, setEditing] = useState<TransportRow | null>();
  const isVehicle = kind === "vehicle";
  const label = isVehicle ? "vehículo" : "conductor";
  const records = useQuery({ queryKey: ["guide-transport", "catalog"], queryFn: () => transportRequest<GuideTransportCatalog>() });
  const save = useMutation({
    mutationFn: (values: Record<string, unknown>) => transportRequest({
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, kind, id: editing?.id }),
    }),
    onSuccess: async () => {
      setEditing(undefined);
      toast.success("Registro guardado.");
      await queryClient.invalidateQueries({ queryKey: ["guide-transport"] });
    },
    onError: (error) => toast.error(error.message),
  });

  function open(row: TransportRow | null) {
    form.resetFields();
    form.setFieldsValue(row ?? { active: true, documentType: "1" });
    setEditing(row);
  }

  const rows = (isVehicle ? records.data?.vehicles ?? [] : records.data?.drivers ?? []).filter((row) => {
    if (status !== "ALL" && row.active !== (status === "ACTIVE")) return false;
    return "plate" in row ? matchesSearch(search, row.plate, row.description, row.circulationCertificate)
      : matchesSearch(search, `${row.names} ${row.surnames}`, row.documentNumber, row.license);
  });
  const columns: ColumnsType<TransportRow> = isVehicle ? [
    { title: "Placa", dataIndex: "plate", width: 130 },
    { title: "Descripción", dataIndex: "description", render: (value) => value || "—" },
    { title: "Certificado de circulación", dataIndex: "circulationCertificate", width: 200, render: (value) => value || "—" },
  ] : [
    { title: "Conductor", render: (_, row) => "names" in row ? `${row.names} ${row.surnames}` : null },
    { title: "Documento", width: 220, render: (_, row) => "documentType" in row ? `${guideDriverDocumentTypes.find((type) => type.value === row.documentType)?.label ?? ""} ${row.documentNumber}` : null },
    { title: "Licencia", dataIndex: "license", width: 140 },
  ];
  columns.push({ title: "Estado", dataIndex: "active", width: 100, render: (active) => active ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> });
  if (canManage) columns.push({ title: "Acciones", width: 90, render: (_, row) => <TableAction label="Editar" icon={<EditOutlined />} onClick={() => open(row)} /> });

  return <Space orientation="vertical" style={{ width: "100%" }}>
    {canManage ? <div style={{ textAlign: "right" }}><Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>Nuevo {label}</Button></div> : null}
    {records.error ? <Alert type="error" showIcon message={records.error.message} /> : null}
    <Table<TransportRow> rowKey="id" columns={columns} dataSource={rows} loading={records.isLoading} scroll={{ x: 700 }} />
    <Modal title={`${editing ? "Editar" : "Nuevo"} ${label}`} open={editing !== undefined} onCancel={() => setEditing(undefined)} onOk={() => form.submit()} okText="Guardar" confirmLoading={save.isPending} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
        {isVehicle ? <>
          <Form.Item name="plate" label="Placa" rules={required}><Input maxLength={25} /></Form.Item>
          <Form.Item name="description" label="Descripción"><Input maxLength={120} /></Form.Item>
          <Form.Item name="circulationCertificate" label="Certificado de circulación"><Input maxLength={30} /></Form.Item>
        </> : <div className="purchase-form-grid">
          <Form.Item name="documentType" label="Tipo de documento" rules={required}><Select options={guideDriverDocumentTypes} /></Form.Item>
          <Form.Item name="documentNumber" label="Número de documento" rules={required}><Input maxLength={20} /></Form.Item>
          <Form.Item name="names" label="Nombres" rules={required}><Input maxLength={100} /></Form.Item>
          <Form.Item name="surnames" label="Apellidos" rules={required}><Input maxLength={100} /></Form.Item>
          <Form.Item name="license" label="Licencia" rules={required}><Input maxLength={30} /></Form.Item>
        </div>}
        <Form.Item name="active" label="Activo" valuePropName="checked"><Switch /></Form.Item>
      </Form>
    </Modal>
  </Space>;
}
