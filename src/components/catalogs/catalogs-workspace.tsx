"use client";

import { RowActions } from "@/components/common/row-actions";
import { TableAction } from "@/components/common/table-action";
import { CheckCircleOutlined, CloudSyncOutlined, DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined, StopOutlined, TagsOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Checkbox, Empty, Form, Input, InputNumber, Select, Space, Tabs, Tooltip } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType, ColumnType } from "antd/es/table";
import { useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";

import { TaxpayerFields } from "./taxpayer-fields";
import { ProductOptionsCatalog } from "./product-options-catalog";
import { GuideTransportCatalogTab } from "./guide-transport-catalog";
import { defaultCustomerTier, tierLabels, tierOptions, type CustomerTier } from "@/modules/products/domain/customer-pricing";

type CatalogType = "SUPPLIER" | "CUSTOMER" | "WAREHOUSE" | "UNIT" | "CURRENCY" | "OPERATOR" | "SIZE" | "COLOR" | "PLANT_TYPE" | "VEHICLE" | "DRIVER";
type DocumentType = "DNI" | "RUC";
type Common = {
  priceTier?: CustomerTier | null;
  id: string;
  code?: string;
  name: string;
  documentType?: DocumentType | null;
  taxId?: string | null;
  email?: string | null;
  phone?: string | null;
  fiscalAddress?: string | null;
  ubigeo?: string | null;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  rucStatus?: string | null;
  rucCondition?: string | null;
  sunatSource?: "SUNAT_API" | "APIS.NET.PE" | null;
  sunatCheckedAt?: string | null;
  symbol?: string;
  decimalPlaces?: number;
  isBase?: boolean;
  active?: boolean;
};
type CustomerBrand = { id: string; name: string; active: boolean };
type Contact = Common & { active: boolean; brands?: CustomerBrand[] };
type Warehouse = Common & { active: boolean };
type Unit = Common & { symbol: string; decimalPlaces: number };
type Currency = Common & { symbol: string; isBase: boolean };
type Catalogs = { suppliers: Contact[]; customers: Contact[]; warehouses: Warehouse[]; units: Unit[]; currencies: Currency[]; operators: Common[] };
type CatalogForm = {
  priceTier?: CustomerTier | null;
  code?: string;
  name: string;
  documentType?: DocumentType;
  taxId?: string;
  email?: string;
  phone?: string;
  fiscalAddress?: string;
  ubigeo?: string;
  department?: string;
  province?: string;
  district?: string;
  rucStatus?: string;
  rucCondition?: string;
  sunatSource?: "SUNAT_API" | "APIS.NET.PE";
  sunatCheckedAt?: string;
  symbol?: string;
  decimalPlaces?: number;
  isBase?: boolean;
};
const labels: Record<CatalogType, { singular: string; plural: string }> = {
  SUPPLIER: { singular: "proveedor", plural: "Proveedores" },
  CUSTOMER: { singular: "cliente", plural: "Clientes" },
  WAREHOUSE: { singular: "almacén", plural: "Almacenes" },
  UNIT: { singular: "unidad", plural: "Unidades" },
  CURRENCY: { singular: "moneda", plural: "Monedas" },
  OPERATOR: { singular: "operario", plural: "Operarios" },
  SIZE: { singular: "talla", plural: "Tallas" },
  COLOR: { singular: "color", plural: "Colores" },
  PLANT_TYPE: { singular: "tipo de planta", plural: "Tipos de planta" },
  VEHICLE: { singular: "vehículo", plural: "Vehículos" },
  DRIVER: { singular: "conductor", plural: "Conductores" },
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

const codeColumn: ColumnType<Common> = { title: "Código", dataIndex: "code", width: 130, render: (value) => <strong>{value}</strong> };
const nameColumn: ColumnType<Common> = { title: "Nombre", dataIndex: "name", width: 260 };
const documentColumn: ColumnType<Common> = {
  title: "Documento", dataIndex: "taxId", width: 190,
  render: (value, row) => value ? <Space size={4}><Tag>{row.documentType ?? (value.length === 8 ? "DNI" : "RUC")}</Tag><span>{value}</span></Space> : "—",
};
const statusColumn: ColumnType<Common> = {
  title: "Estado", dataIndex: "active", width: 100,
  render: (value) => value === false ? <Tag>Inactivo</Tag> : <Tag color="green">Activo</Tag>,
};

const commonColumns: ColumnsType<Common> = [codeColumn, nameColumn];
const contactColumns: ColumnsType<Common> = [...commonColumns, documentColumn, statusColumn];
const customerActionsWidth = 136;
const customerColumns: ColumnsType<Common> = [
  { ...codeColumn, width: 115 },
  // El nombre ocupa el espacio restante y puede envolver razones sociales largas.
  { ...nameColumn, width: undefined, onCell: () => ({ style: { overflowWrap: "anywhere" } }) },
  { ...documentColumn, width: 165 },
  { title: "Tipo de cliente", dataIndex: "priceTier", width: 145, render: (tier: CustomerTier | null) => tierLabels[tier ?? defaultCustomerTier] },
  { ...statusColumn, width: 95 },
];

export function CatalogsWorkspace({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const [active, setActive] = useState<CatalogType>("SUPPLIER");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Common>();
  const [form] = Form.useForm<CatalogForm>();
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [documentFilter, setDocumentFilter] = useState<DocumentType>();
  const [brandCustomer, setBrandCustomer] = useState<Contact>();
  const [newBrand, setNewBrand] = useState("");
  const [editingBrand, setEditingBrand] = useState<{ id: string; name: string }>();
  const [settingsForm] = Form.useForm<{ igvRate: number }>();

  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: () => api<Catalogs>("/api/v1/catalogs") });
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<{ igvRate: string }>("/api/v1/settings") });
  const refreshCatalogDependencies = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["catalogs"] }),
    queryClient.invalidateQueries({ queryKey: ["purchase-options"] }),
    queryClient.invalidateQueries({ queryKey: ["order-options"] }),
    queryClient.invalidateQueries({ queryKey: ["quotation-options"] }),
    queryClient.invalidateQueries({ queryKey: ["inventory-options"] }),
    queryClient.invalidateQueries({ queryKey: ["production-options"] }),
    queryClient.invalidateQueries({ queryKey: ["recipe-options"] }),
    queryClient.invalidateQueries({ queryKey: ["warehouse-layout"] }),
  ]);
  const create = useMutation({
    mutationFn: (values: CatalogForm) => api("/api/v1/catalogs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: active, ...values }) }),
    onSuccess: async () => { toast.success(`${labels[active].singular[0].toUpperCase()}${labels[active].singular.slice(1)} creado.`); setOpen(false); form.resetFields(); await refreshCatalogDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const update = useMutation({
    mutationFn: (values: CatalogForm) => api(`/api/v1/catalogs/${active}/${editing?.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }),
    onSuccess: async () => { toast.success("Registro actualizado."); setOpen(false); setEditing(undefined); form.resetFields(); await refreshCatalogDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const updateSettings = useMutation({
    mutationFn: (values: { igvRate: number }) => api("/api/v1/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }),
    onSuccess: async () => {
      toast.success("Configuración actualizada.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["settings"] }),
        queryClient.invalidateQueries({ queryKey: ["purchase-options"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory-options"] }),
      ]);
    },
    onError: (error) => toast.error(error.message),
  });
  const syncSunatClients = useMutation({
    mutationFn: () => api<{ created: number; updated: number }>("/api/v1/electronic-billing/clients/sync", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    onSuccess: async (result) => { toast.success(`${result.created} cliente(s) importados y ${result.updated} actualizados desde la API SUNAT.`); await refreshCatalogDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const changeStatus = useMutation({
    mutationFn: ({ type, id, nextActive }: { type: "SUPPLIER" | "CUSTOMER" | "WAREHOUSE" | "OPERATOR"; id: string; nextActive: boolean }) => api(`/api/v1/catalogs/${type}/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ active: nextActive }) }),
    onSuccess: async (_, variables) => {
      toast.success(`${labels[variables.type].singular[0].toUpperCase()}${labels[variables.type].singular.slice(1)} ${variables.nextActive ? "reactivado" : "inactivado"}.`);
      await refreshCatalogDependencies();
    },
    onError: (error) => toast.error(error.message),
  });
  const deleteWarehouse = useMutation({
    mutationFn: (id: string) => api(`/api/v1/catalogs/WAREHOUSE/${id}`, { method: "DELETE" }),
    onSuccess: async () => { toast.success("Almacén eliminado."); await refreshCatalogDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshBrandDependencies = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["catalogs"] }),
    queryClient.invalidateQueries({ queryKey: ["production-options"] }),
    queryClient.invalidateQueries({ queryKey: ["order-options"] }),
  ]);
  const createBrand = useMutation({
    mutationFn: ({ customerId, name }: { customerId: string; name: string }) => api(`/api/v1/catalogs/CUSTOMER/${customerId}/brands`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }),
    onSuccess: async () => { toast.success("Logo/marca agregado."); setNewBrand(""); await refreshBrandDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const updateBrand = useMutation({
    mutationFn: ({ customerId, brandId, name, active }: { customerId: string; brandId: string; name?: string; active?: boolean }) => api(`/api/v1/catalogs/CUSTOMER/${customerId}/brands/${brandId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, active }) }),
    onSuccess: async () => { toast.success("Logo/marca actualizado."); setEditingBrand(undefined); await refreshBrandDependencies(); },
    onError: (error) => toast.error(error.message),
  });
  const deleteBrand = useMutation({
    mutationFn: ({ customerId, brandId }: { customerId: string; brandId: string }) => api(`/api/v1/catalogs/CUSTOMER/${customerId}/brands/${brandId}`, { method: "DELETE" }),
    onSuccess: async () => { toast.success("Logo/marca eliminado."); await refreshBrandDependencies(); },
    onError: (error) => toast.error(error.message),
  });

  const openCreate = () => {
    setEditing(undefined);
    form.resetFields();
    form.setFieldsValue(active === "UNIT" ? { decimalPlaces: 3 } : active === "CURRENCY" ? { isBase: false } : active === "CUSTOMER" ? { documentType: "RUC", priceTier: defaultCustomerTier } : active === "SUPPLIER" ? { documentType: "RUC" } : {});
    setOpen(true);
  };
  const openEdit = (record: Common) => {
    setEditing(record);
    form.setFieldsValue({
      ...record,
      priceTier: record.priceTier ?? defaultCustomerTier,
      documentType: record.documentType ?? (record.taxId?.length === 8 ? "DNI" : "RUC"),
      taxId: record.taxId ?? undefined,
      email: record.email ?? undefined,
      phone: record.phone ?? undefined,
      fiscalAddress: record.fiscalAddress ?? undefined,
      ubigeo: record.ubigeo ?? undefined,
      department: record.department ?? undefined,
      province: record.province ?? undefined,
      district: record.district ?? undefined,
      rucStatus: record.rucStatus ?? undefined,
      rucCondition: record.rucCondition ?? undefined,
      sunatSource: record.sunatSource ?? undefined,
      sunatCheckedAt: record.sunatCheckedAt ?? undefined,
    });
    setOpen(true);
  };

  const table = (type: CatalogType, data: Common[], columns: ColumnsType<Common> = commonColumns) => {
    const isCustomer = type === "CUSTOMER";
    const scrollWidth = isCustomer ? 710 + (canManage ? customerActionsWidth : 0) : type === "SUPPLIER" ? 900 : 720;
    const actionColumns: ColumnsType<Common> = canManage ? [{
      title: "Acciones",
      width: isCustomer ? customerActionsWidth : type === "UNIT" || type === "CURRENCY" ? 96 : 136,
      render: (_: unknown, row: Common) => <RowActions>
        <TableAction label="Editar" icon={<EditOutlined />} onClick={() => openEdit(row)} />
        {type === "CUSTOMER" ? <TableAction label="Logos / marcas" icon={<TagsOutlined />} onClick={() => { setBrandCustomer(row as Contact); setNewBrand(""); setEditingBrand(undefined); }} /> : null}
        {type === "SUPPLIER" || type === "CUSTOMER" || type === "WAREHOUSE" || type === "OPERATOR" ? <TableAction label={row.active === false ? "Reactivar" : type === "WAREHOUSE" ? "Desactivar" : "Inactivar"} danger={row.active !== false} icon={row.active === false ? <CheckCircleOutlined /> : <StopOutlined />} loading={changeStatus.isPending} onClick={() => {
            const nextActive = row.active === false;
            const content = type === "WAREHOUSE"
              ? nextActive
                ? `${row.name} volverá a estar disponible en los selectores de almacén.`
                : "Solo se desactiva si no tiene stock en mano ni reservado; el historial se conserva."
              : nextActive ? `${row.name} volverá a estar disponible en nuevas operaciones.` : `${row.name} conservará todo su historial, pero dejará de aparecer al crear nuevas ${type === "SUPPLIER" ? "compras" : type === "OPERATOR" ? "órdenes de producción" : "órdenes de pedido"}.`;
            Modal.confirm({
              title: `¿${nextActive ? "Reactivar" : type === "WAREHOUSE" ? "Desactivar" : "Inactivar"} ${labels[type].singular}?`,
              content,
              okText: nextActive ? "Reactivar" : type === "WAREHOUSE" ? "Desactivar" : "Inactivar",
              cancelText: "Cancelar",
              okButtonProps: { danger: !nextActive },
              onOk: () => changeStatus.mutateAsync({ type, id: row.id, nextActive }),
            });
          }} /> : null}
        {type === "WAREHOUSE" ? <TableAction label="Eliminar" danger icon={<DeleteOutlined />} loading={deleteWarehouse.isPending} onClick={() => Modal.confirm({ title: `¿Eliminar ${row.name}?`, content: "Solo se elimina si nunca tuvo movimientos, stock ni documentos asociados.", okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true }, onOk: () => deleteWarehouse.mutateAsync(row.id) })} /> : null}
      </RowActions>,
    }] : [];
    return <Table
      rowKey="id"
      loading={catalogs.isLoading}
      dataSource={data.filter((row) => {
        const supportsActiveStatus = type === "SUPPLIER" || type === "CUSTOMER" || type === "WAREHOUSE" || type === "OPERATOR";
        return matchesSearch(search, row.code, row.name, row.taxId, row.symbol)
          && (!supportsActiveStatus || activeFilter === "ALL" || row.active === (activeFilter === "ACTIVE"))
          && (!(type === "SUPPLIER" || type === "CUSTOMER") || !documentFilter || row.documentType === documentFilter);
      })}
      columns={[...columns, ...actionColumns]}
      tableLayout={isCustomer ? "fixed" : undefined}
      scroll={{ x: scrollWidth }}
      pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32], showTotal: (total) => `${total} registros` }}
      locale={{ emptyText: <Empty description={`No hay ${labels[type].plural.toLowerCase()}`} /> }}
    />;
  };
  const tabs = [
    { key: "SUPPLIER", label: "Proveedores", children: table("SUPPLIER", catalogs.data?.suppliers ?? [], contactColumns) },
    { key: "CUSTOMER", label: "Clientes", children: table("CUSTOMER", catalogs.data?.customers ?? [], customerColumns) },
    { key: "WAREHOUSE", label: "Almacenes", children: table("WAREHOUSE", catalogs.data?.warehouses ?? [], [...commonColumns, { title: "Estado", dataIndex: "active", width: 110, render: (value) => value ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> }]) },
    { key: "UNIT", label: "Unidades", children: table("UNIT", catalogs.data?.units ?? [], [...commonColumns, { title: "Símbolo", dataIndex: "symbol", width: 120 }, { title: "Decimales", dataIndex: "decimalPlaces", width: 120 }]) },
    { key: "CURRENCY", label: "Monedas", children: table("CURRENCY", catalogs.data?.currencies ?? [], [...commonColumns, { title: "Símbolo", dataIndex: "symbol", width: 120 }, { title: "Tipo", dataIndex: "isBase", width: 130, render: (value) => value ? <Tag color="gold">Moneda base</Tag> : "Alterna" }]) },
    { key: "OPERATOR", label: "Operarios", children: table("OPERATOR", catalogs.data?.operators ?? [], [nameColumn, statusColumn]) },
    { key: "SIZE", label: "Tallas", children: <ProductOptionsCatalog type="SIZE" canManage={canManage} search={search} /> },
    { key: "COLOR", label: "Colores", children: <ProductOptionsCatalog type="COLOR" canManage={canManage} search={search} /> },
    { key: "PLANT_TYPE", label: "Tipos de planta", children: <ProductOptionsCatalog type="PLANT_TYPE" canManage={canManage} search={search} /> },
    { key: "VEHICLE", label: "Vehículos", children: <GuideTransportCatalogTab kind="vehicle" canManage={canManage} search={search} status={activeFilter} /> },
    { key: "DRIVER", label: "Conductores", children: <GuideTransportCatalogTab kind="driver" canManage={canManage} search={search} status={activeFilter} /> },
  ];
  const contactCatalog = active === "SUPPLIER" || active === "CUSTOMER";
  const transportCatalog = active === "VEHICLE" || active === "DRIVER";
  const statusCatalog = contactCatalog || active === "WAREHOUSE" || active === "OPERATOR" || transportCatalog;
  const operatorCatalog = active === "OPERATOR";
  const productCatalog = active === "SIZE" || active === "COLOR" || active === "PLANT_TYPE";
  const brandList = catalogs.data?.customers.find((item) => item.id === brandCustomer?.id)?.brands ?? [];

  function selectCatalog(key: CatalogType) {
    setActive(key);
    setDocumentFilter(undefined);
  }

  return <>
    <div className="page-heading">
      <ModuleHeadingIntro title="Catálogos" eyebrow="Maestros" description="Administra los datos base usados por compras, almacén, productos, producción y pedidos." />
      <Space wrap className="module-actions">
        <TableSearch value={search} onChange={setSearch} placeholder={active === "VEHICLE" ? "Buscar placa o descripción" : active === "DRIVER" ? "Buscar nombre, documento o licencia" : productCatalog ? "Buscar código o nombre" : "Buscar código, nombre o documento"} />
        {statusCatalog ? <AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={documentFilter ? 2 : 1}
          onClear={() => { setActiveFilter("ACTIVE"); setDocumentFilter(undefined); }}>
          <AdvancedFilterField label="Estado del registro">
            <Select value={activeFilter} onChange={setActiveFilter} style={{ width: "100%" }} options={[
              { value: "ACTIVE", label: "Activos" }, { value: "INACTIVE", label: "Inactivos" }, { value: "ALL", label: "Todos" },
            ]} />
          </AdvancedFilterField>
          {contactCatalog ? <AdvancedFilterField label="Tipo de documento">
            <Select allowClear placeholder="Todos los documentos" value={documentFilter} onChange={setDocumentFilter}
              options={[{ value: "DNI", label: "DNI" }, { value: "RUC", label: "RUC" }]} style={{ width: "100%" }} />
          </AdvancedFilterField> : null}
        </AdvancedFiltersDrawer> : null}
        {canManage && active === "CUSTOMER" ? <Button icon={<CloudSyncOutlined />} loading={syncSunatClients.isPending}
          onClick={() => syncSunatClients.mutate()}>Sincronizar clientes SUNAT</Button> : null}
        <Tooltip title="Actualizar">
          <Button icon={<ReloadOutlined />} aria-label="Actualizar"
            onClick={() => transportCatalog ? queryClient.invalidateQueries({ queryKey: ["guide-transport", "catalog"] }) : productCatalog ? queryClient.invalidateQueries({ queryKey: ["product-options", "catalog"] }) : catalogs.refetch()} />
        </Tooltip>
      </Space>
    </div>
    <Card className="section-card" title={labels[active].plural} extra={canManage && !productCatalog && !transportCatalog ? <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Nuevo {labels[active].singular}</Button> : null}>
      {!productCatalog && !transportCatalog && catalogs.error ? <Alert type="error" showIcon message={catalogs.error.message} style={{ marginBottom: 16 }} /> : null}
      <Select className="catalogs-tab-selector" aria-label="Catálogo" value={active} onChange={selectCatalog}
        options={tabs.map(({ key, label }) => ({ value: key, label }))} />
      <Tabs className="catalogs-tabs" activeKey={active} onChange={(key) => selectCatalog(key as CatalogType)} items={tabs} />
    </Card>
    {settings.data ? <Card className="section-card" title="Configuración general" style={{ marginTop: 16 }}>
      <Form form={settingsForm} layout="vertical" initialValues={{ igvRate: Number(settings.data.igvRate) }} onFinish={(values) => updateSettings.mutate(values)}>
        <Form.Item name="igvRate" label="IGV (%)" rules={[{ required: true }]} extra="Tasa aplicada por defecto a las compras y al costo de referencia de los ítems de Almacén.">
          <InputNumber min={0} max={100} precision={2} style={{ width: 200 }} disabled={!canManage} />
        </Form.Item>
        {canManage ? <Button type="primary" htmlType="submit" loading={updateSettings.isPending}>Guardar configuración</Button> : null}
      </Form>
    </Card> : null}
    <Modal
      className="compact-form-modal"
      title={`${editing ? "Editar" : "Nuevo"} ${labels[active].singular}`}
      width={760}
      open={open}
      onCancel={() => { setOpen(false); setEditing(undefined); }}
      onOk={() => form.submit()}
      okText={editing ? "Guardar cambios" : "Crear"}
      confirmLoading={create.isPending || update.isPending}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => editing ? update.mutate(values) : create.mutate(values)}
      >
        {contactCatalog ? <>
          {editing ? <Form.Item label="Código"><Input disabled value={editing.code} /></Form.Item> : null}
          <TaxpayerFields />
          {active === "CUSTOMER" && <Form.Item name="priceTier" label="Tipo de cliente"><Select options={tierOptions} /></Form.Item>}
          <div className="catalog-contact-grid">
            <Form.Item name="email" label="Correo"><Input type="email" /></Form.Item>
            <Form.Item name="phone" label="Teléfono"><Input /></Form.Item>
          </div>
        </> : operatorCatalog ? <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input maxLength={150} autoFocus /></Form.Item> : <div className="modal-form-grid modal-form-grid-2">
          <Form.Item name="code" label={active === "CURRENCY" ? "Código ISO" : "Código"} rules={[{ required: true }, ...(active === "CURRENCY" ? [{ len: 3, message: "Usa el código ISO de 3 letras" }] : [])]}>
            <Input disabled={Boolean(editing)} placeholder={active === "CURRENCY" ? "PEN" : undefined} />
          </Form.Item>
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input /></Form.Item>
          {active === "UNIT" ? <><Form.Item name="symbol" label="Símbolo" rules={[{ required: true }]}><Input placeholder="kg" /></Form.Item><Form.Item name="decimalPlaces" label="Cantidad de decimales" rules={[{ required: true }]}><InputNumber min={0} max={6} style={{ width: "100%" }} /></Form.Item></> : null}
          {active === "CURRENCY" ? <><Form.Item name="symbol" label="Símbolo" rules={[{ required: true }]}><Input placeholder="S/" /></Form.Item><Form.Item name="isBase" valuePropName="checked"><Checkbox>Usar como moneda base</Checkbox></Form.Item></> : null}
        </div>}
      </Form>
    </Modal>
    <Modal
      title={`Logos / marcas · ${brandCustomer?.name ?? ""}`}
      open={Boolean(brandCustomer)}
      onCancel={() => { setBrandCustomer(undefined); setNewBrand(""); setEditingBrand(undefined); }}
      footer={null}
      width={640}
      destroyOnHidden
    >
      {canManage ? <Space.Compact style={{ width: "100%", marginBottom: 12 }}>
        <Input value={newBrand} onChange={(event) => setNewBrand(event.target.value)} placeholder="Nombre del logo/marca" maxLength={150} onPressEnter={() => newBrand.trim() && createBrand.mutate({ customerId: brandCustomer!.id, name: newBrand.trim() })} />
        <Button type="primary" icon={<PlusOutlined />} loading={createBrand.isPending} disabled={!newBrand.trim()} onClick={() => createBrand.mutate({ customerId: brandCustomer!.id, name: newBrand.trim() })}>Agregar</Button>
      </Space.Compact> : null}
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={brandList}
        locale={{ emptyText: <Empty description="Este cliente aún no tiene logos/marcas" /> }}
        columns={[
          {
            title: "Logo / marca",
            render: (_: unknown, brand: CustomerBrand) => editingBrand?.id === brand.id
              ? <Space.Compact style={{ width: "100%" }}>
                <Input value={editingBrand.name} onChange={(event) => setEditingBrand({ id: brand.id, name: event.target.value })} maxLength={150} onPressEnter={() => editingBrand.name.trim() && updateBrand.mutate({ customerId: brandCustomer!.id, brandId: brand.id, name: editingBrand.name.trim() })} />
                <Button type="primary" loading={updateBrand.isPending} disabled={!editingBrand.name.trim()} onClick={() => updateBrand.mutate({ customerId: brandCustomer!.id, brandId: brand.id, name: editingBrand.name.trim() })}>Guardar</Button>
                <Button onClick={() => setEditingBrand(undefined)}>Cancelar</Button>
              </Space.Compact>
              : <Space><span>{brand.name}</span>{brand.active ? null : <Tag>Inactivo</Tag>}</Space>,
          },
          {
            title: "Acciones",
            width: 120,
            render: (_: unknown, brand: CustomerBrand) => <Space wrap>
              <TableAction label="Editar" icon={<EditOutlined />} onClick={() => setEditingBrand({ id: brand.id, name: brand.name })} />
              <TableAction label={brand.active ? "Desactivar" : "Reactivar"} icon={brand.active ? <StopOutlined /> : <CheckCircleOutlined />} loading={updateBrand.isPending} onClick={() => updateBrand.mutate({ customerId: brandCustomer!.id, brandId: brand.id, active: !brand.active })} />
              <TableAction label="Eliminar" icon={<DeleteOutlined />} danger loading={deleteBrand.isPending} onClick={() => Modal.confirm({ title: "¿Eliminar logo/marca?", content: `Se eliminará "${brand.name}". Si ya se usó en órdenes de producción, desactívalo en su lugar.`, okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true }, onOk: () => deleteBrand.mutateAsync({ customerId: brandCustomer!.id, brandId: brand.id }) })} />
            </Space>,
          },
        ]}
      />
    </Modal>
  </>;
}
