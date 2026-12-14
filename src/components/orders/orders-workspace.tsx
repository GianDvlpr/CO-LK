"use client";

import { TableAction } from "@/components/common/table-action";
import { CameraOutlined, CheckOutlined, EditOutlined, InboxOutlined, PlusOutlined, ReloadOutlined, SendOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, DatePicker, Empty, Form, Input, InputNumber, Modal, Select, Space, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import Decimal from "decimal.js";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ModuleImportButton } from "@/components/imports/module-import-button";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { CreatableSelect } from "@/components/common/quick-create/creatable-select";
import { ContactQuickCreateModal } from "@/components/common/quick-create/catalog-quick-create";
import { ProductCreateModal } from "@/components/common/quick-create/product-create-modal";
import { formatQuantity } from "@/lib/format/number";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";
import { OrderImageImportModal } from "@/components/orders/order-image-import-modal";
import { OrderRangeQuantitiesModal, type RangeQuantityRow } from "@/components/orders/order-range-quantities-modal";
import { sizeGroupLabel, type ProductSizeGroup } from "@/modules/products/domain/size-groups";
import { orderVariantRangeGroupKey, sortOrderRangeVariants, variantsInInclusiveRange } from "@/modules/orders/domain/order-variant-range";

import { suggestedPrice, type ProductPrices, type CustomerTier } from "@/modules/products/domain/customer-pricing";

type Variant = { id: string; sku: string; insertCode?: string | null; heelPolished?: boolean; presentationCode?: string | null; displayName?: string | null; product: ProductPrices & { id: string; code: string; matrixCode: string; name: string; sizeGroup: ProductSizeGroup }; size: { code: string; name: string; group: ProductSizeGroup; numericValue?: number | null }; color: { code: string; name: string }; secondaryColor?: { code: string; name: string } | null; inventoryItem: { unit: { symbol: string } } };
type Customer = { priceTier?: CustomerTier | null; id: string; code: string; name: string; taxId?: string; brands: { id: string; name: string; active: boolean }[] };
type ComponentItem = { id: string; code: string; name: string; type: string; componentMaterial?: "PVC" | "TR" | "PU" | "EVA" | null; active: boolean; unit: { symbol: string } };
type Options = { customers: Customer[]; variants: Variant[]; componentItems: ComponentItem[]; currencies: { id: string; code: string; name: string; symbol: string; isBase: boolean; exchangeRates: { rate: string; rateDate: string }[] }[]; imageImport: { cloudinaryConfigured: boolean; providers: { value: "openai" | "anthropic"; label: string }[] } };
type Line = { id: string; quantity: string; unitPrice: string; fenceItem?: ComponentItem | null; toeInsertItem?: ComponentItem | null; heelInsertItem?: ComponentItem | null; productVariant: { sku: string; product: { code: string; name: string }; size: { name: string }; color: { name: string } } };
type Order = { id: string; number: string; status: string; origin: "MANUAL" | "IMAGE_ALREADY_PRODUCED"; fulfillment: "FROM_STOCK" | "TO_PRODUCE"; requestedAt: string; promisedAt?: string; notes?: string; customer: { code: string; name: string }; customerBrand?: { id: string; name: string; active: boolean } | null; lines: Line[] };
type OrderForm = { customerId: string; customerBrandId?: string; requestedAt: Dayjs; promisedAt?: Dayjs; notes?: string; fulfillment: "FROM_STOCK" | "TO_PRODUCE"; lines: { productVariantId: string; fenceItemId?: string; toeInsertItemId?: string; heelInsertItemId?: string; quantity: number; unitPrice: number }[] };
type VariantGroup = { key: string; label: string; variants: Variant[] };
type QuickRange = { groupKey?: string; fromVariantId?: string; toVariantId?: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, init); const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación."); return payload.data; }
const labels: Record<string, [string, string]> = { DRAFT: ["Borrador", "blue"], CONFIRMED: ["Confirmado", "gold"], IN_PRODUCTION: ["En producción", "processing"], READY: ["Listo", "cyan"], DISPATCHED: ["Despachado", "green"], CANCELLED: ["Cancelado", "default"] };

function variantColors(variant: Variant) {
  return [variant.color.name, variant.secondaryColor?.name].filter(Boolean).join(" / ");
}

function variantFinish(variant: Variant) {
  return [variant.insertCode ? `Inserto ${variant.insertCode}` : null, variant.heelPolished ? "Talón pulido" : null, variant.presentationCode ? `Presentación ${variant.presentationCode}` : null].filter(Boolean).join(" · ");
}

function variantLabel(variant: Variant) {
  const finish = variantFinish(variant);
  return `${variant.sku} · ${variant.product.matrixCode} · ${variant.product.name} · Talla ${variant.size.code} · ${variantColors(variant)}${finish ? ` · ${finish}` : ""}`;
}

function variantGroupLabel(variant: Variant) {
  const finish = variantFinish(variant);
  return `${variant.product.matrixCode} · ${variant.product.name} · ${variantColors(variant)} · ${sizeGroupLabel(variant.size.group)}${finish ? ` · ${finish}` : ""}`;
}

export function OrdersWorkspace({ permissions }: { permissions: string[] }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickProductOpen, setQuickProductOpen] = useState(false);
  const [imageImportOpen, setImageImportOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>();
  const [customerFilter, setCustomerFilter] = useState<string>();
  const [editing, setEditing] = useState<Order>();
  const [quickRange, setQuickRange] = useState<QuickRange>({});
  const [rangeModalOpen, setRangeModalOpen] = useState(false);
  const [rangeRows, setRangeRows] = useState<RangeQuantityRow[]>([]);
  const [form] = Form.useForm<OrderForm>();
  const selectedCustomerId = Form.useWatch("customerId", form);
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api<{ items: Order[] }>("/api/v1/orders") });
  const filteredOrders = (orders.data?.items ?? []).filter((order) => matchesSearch(search, order.number, order.customer.name, order.customer.code) && (!statusFilter || order.status === statusFilter) && (!customerFilter || order.customer.code === customerFilter));
  const options = useQuery({ queryKey: ["order-options"], queryFn: () => api<Options>("/api/v1/orders/options") });
  const variantGroups = useMemo(() => {
    const grouped = new Map<string, VariantGroup>();
    for (const variant of options.data?.variants ?? []) {
      const key = orderVariantRangeGroupKey(variant);
      const current = grouped.get(key);
      if (current) current.variants.push(variant);
      else grouped.set(key, { key, label: variantGroupLabel(variant), variants: [variant] });
    }
    return [...grouped.values()].map((group) => ({ ...group, variants: sortOrderRangeVariants(group.variants) })).sort((left, right) => left.label.localeCompare(right.label, "es", { numeric: true }));
  }, [options.data?.variants]);
  const selectedVariantGroup = variantGroups.find((group) => group.key === quickRange.groupKey);
  const refresh = async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["orders"] }), queryClient.invalidateQueries({ queryKey: ["pick-pack-options"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["kardex"] })]); };
  const save = useMutation({ mutationFn: (values: OrderForm) => api(editing ? `/api/v1/orders/${editing.id}` : "/api/v1/orders", { method: editing ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, requestedAt: values.requestedAt.format("YYYY-MM-DD"), promisedAt: values.promisedAt?.format("YYYY-MM-DD") }) }), onSuccess: async () => { toast.success(editing ? "Pedido actualizado." : "Pedido creado como borrador."); setOpen(false); setEditing(undefined); form.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });
  const transition = useMutation({ mutationFn: ({ id, action }: { id: string; action: string }) => api(`/api/v1/orders/${id}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), onSuccess: async (_, variables) => {
    if (variables.action === "confirm") {
      const order = orders.data?.items.find((item) => item.id === variables.id);
      if (order?.fulfillment === "TO_PRODUCE") {
        toast.success("Pedido confirmado para producción.", { action: { label: "Crear orden de producción", onClick: () => router.push(`/dashboard/production?salesOrderId=${variables.id}`) } });
        await refresh();
        return;
      }
      toast.success("Pedido confirmado y stock reservado.");
    } else {
      toast.success("Pedido despachado y kardex actualizado.");
    }
    await refresh();
  }, onError: (error) => toast.error(error.message) });
  const priceFor = (customerId: string, variantId: string) => suggestedPrice(
    options.data?.customers.find((item) => item.id === customerId)?.priceTier,
    options.data?.variants.find((item) => item.id === variantId)?.product, 1,
  );
  const changeCustomer = (customerId: string, newTier?: CustomerTier | null) => {
    form.setFieldValue("customerBrandId", undefined);
    (form.getFieldValue("lines") ?? []).forEach((line: OrderForm["lines"][number], index: number) => {
      if (!line?.productVariantId) return;
      const product = options.data?.variants.find((item) => item.id === line.productVariantId)?.product;
      const tier = newTier ?? options.data?.customers.find((item) => item.id === customerId)?.priceTier;
      form.setFieldValue(["lines", index, "unitPrice"], suggestedPrice(tier, product, 1));
    });
  };
  const applyRangeRows = (rows: RangeQuantityRow[]) => {
    const currentLines = (form.getFieldValue("lines") ?? []) as Partial<OrderForm["lines"][number]>[];
    const added = rows.filter((row) => !row.disabled);
    form.setFieldValue("lines", [
      ...currentLines.filter((line) => line.productVariantId),
      ...added.map((row) => ({ productVariantId: row.variantId, quantity: row.quantity, unitPrice: row.unitPrice })),
    ]);
    if (added.length) toast.success(`${added.length} talla${added.length === 1 ? "" : "s"} agregada${added.length === 1 ? "" : "s"}.`);
    setQuickRange({});
    setRangeModalOpen(false);
  };
  const openCreate = () => { setEditing(undefined); setQuickRange({}); form.resetFields(); form.setFieldsValue({ requestedAt: dayjs(), fulfillment: "FROM_STOCK", lines: [{ quantity: 1, unitPrice: 0 }] }); setOpen(true); };
  const openEdit = (order: Order) => { setEditing(order); setQuickRange({}); form.setFieldsValue({ customerId: options.data?.customers.find((item) => item.code === order.customer.code)?.id, customerBrandId: order.customerBrand?.id, requestedAt: dayjs(order.requestedAt), promisedAt: order.promisedAt ? dayjs(order.promisedAt) : undefined, notes: order.notes, fulfillment: order.fulfillment, lines: order.lines.map((line) => ({ productVariantId: options.data?.variants.find((item) => item.sku === line.productVariant.sku)?.id ?? "", fenceItemId: line.fenceItem?.id, toeInsertItemId: line.toeInsertItem?.id, heelInsertItemId: line.heelInsertItem?.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })) }); setOpen(true); };
  const customerBrands = Array.from(new Map([
    ...(options.data?.customers.find((customer) => customer.id === selectedCustomerId)?.brands ?? []),
    ...(editing?.customerBrand && options.data?.customers.find((customer) => customer.code === editing.customer.code)?.id === selectedCustomerId ? [editing.customerBrand] : []),
  ].map((brand) => [brand.id, brand])).values());
  const componentOptionsFor = (lineIndex: number) => Array.from(new Map([
    ...(options.data?.componentItems ?? []),
    ...([editing?.lines[lineIndex]?.fenceItem, editing?.lines[lineIndex]?.toeInsertItem, editing?.lines[lineIndex]?.heelInsertItem].filter((item): item is ComponentItem => Boolean(item))),
  ].map((item) => [item.id, item])).values()).map((item) => ({ value: item.id, label: `${item.code} · ${item.name}${item.componentMaterial ? ` · ${item.componentMaterial}` : ""} · ${item.unit.symbol}${item.active === false ? " · Inactivo" : ""}` }));

  const lineColumns: ColumnsType<Line> = [
    { title: "SKU", render: (_, row) => <strong>{row.productVariant.sku}</strong> },
    { title: "Producto", render: (_, row) => `${row.productVariant.product.name} · ${row.productVariant.size.name} · ${row.productVariant.color.name}` },
    { title: "Adiciones", width: 330, render: (_, row) => <Space size={[4, 4]} wrap>{row.fenceItem ? <Tag>Cerco/vira: {row.fenceItem.code}{row.fenceItem.componentMaterial ? ` · ${row.fenceItem.componentMaterial}` : ""}</Tag> : null}{row.toeInsertItem ? <Tag>Inserto punta: {row.toeInsertItem.code}{row.toeInsertItem.componentMaterial ? ` · ${row.toeInsertItem.componentMaterial}` : ""}</Tag> : null}{row.heelInsertItem ? <Tag>Inserto talón: {row.heelInsertItem.code}{row.heelInsertItem.componentMaterial ? ` · ${row.heelInsertItem.componentMaterial}` : ""}</Tag> : null}{!row.fenceItem && !row.toeInsertItem && !row.heelInsertItem ? <Typography.Text type="secondary">Sin adiciones</Typography.Text> : null}</Space> },
    { title: "Cantidad", dataIndex: "quantity", align: "right", render: (value) => formatQuantity(value) },
    { title: "Precio unit.", dataIndex: "unitPrice", align: "right", render: (value) => `S/ ${new Decimal(value).toFixed(5)}` },
    { title: "Importe", align: "right", render: (_, row) => `S/ ${new Decimal(row.quantity).mul(row.unitPrice).toFixed(2)}` },
  ];
  const columns: ColumnsType<Order> = [
    { title: "Pedido", dataIndex: "number", width: 130, render: (value) => <strong>{value}</strong> },
    { title: "Cliente / marca", width: 230, render: (_, row) => <><strong>{row.customer.name}</strong><br /><Typography.Text type="secondary">{row.customer.code} · {row.customerBrand?.name ?? "Sin marca"}</Typography.Text></> },
    { title: "Solicitud", dataIndex: "requestedAt", width: 120, render: (value) => dayjs(value).format("DD/MM/YYYY") },
    { title: "Entrega", dataIndex: "promisedAt", width: 120, render: (value) => value ? dayjs(value).format("DD/MM/YYYY") : "—" },
    { title: "Líneas", width: 80, align: "center", render: (_, row) => row.lines.length },
    { title: "Total", width: 130, align: "right", render: (_, row) => `S/ ${row.lines.reduce((sum, line) => sum.add(new Decimal(line.quantity).mul(line.unitPrice)), new Decimal(0)).toFixed(2)}` },
    { title: "Estado", dataIndex: "status", width: 130, render: (value) => { const [label, color] = labels[value] ?? [value, "default"]; return <Tag color={color}>{label}</Tag>; } },
    { title: "Origen", dataIndex: "origin", width: 135, render: (value) => value === "IMAGE_ALREADY_PRODUCED" ? <Tag color="purple">Foto fabricada</Tag> : <Tag>Manual</Tag> },
    { title: "Atención", dataIndex: "fulfillment", width: 130, render: (value) => value === "TO_PRODUCE" ? <Tag color="geekblue">Para producir</Tag> : <Tag color="green">Desde stock</Tag> },
    { title: "Acciones", fixed: "right", width: 152, render: (_, row) => <Space wrap>
      {row.status === "DRAFT" && permissions.includes("orders.update") ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => openEdit(row)} /> : null}
      {row.status === "DRAFT" && permissions.includes("orders.confirm") ? <TableAction label="Confirmar" icon={<CheckOutlined />} onClick={() => Modal.confirm({ title: `¿Confirmar ${row.number}?`, content: row.fulfillment === "TO_PRODUCE" ? "El pedido se atenderá con una orden de producción; no se reservará stock." : "Se reservará el stock disponible del almacén principal.", okText: "Confirmar", onOk: () => transition.mutateAsync({ id: row.id, action: "confirm" }) })} /> : null}
      {row.status === "CONFIRMED" && permissions.includes("pick_pack.read") ? <TableAction label="Pick & Pack" icon={<InboxOutlined />} href="/dashboard/pick-pack" /> : null}
      {row.status === "READY" && permissions.includes("orders.dispatch") ? <TableAction label="Despachar" type="primary" icon={<SendOutlined />} onClick={() => Modal.confirm({ title: `¿Despachar ${row.number}?`, content: "Se descontarán del kardex las cantidades empacadas en Pick & Pack.", okText: "Despachar", onOk: () => transition.mutateAsync({ id: row.id, action: "dispatch" }) })} /> : null}
    </Space> },
  ];

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Pedidos" eyebrow="Ventas" description="Registra pedidos por cliente y variante. Según su atención, al confirmar se reserva stock o el pedido se deriva a Producción; Pick & Pack registra la preparación y habilita el despacho final." /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar número o cliente" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={[statusFilter, customerFilter].filter(Boolean).length} onClear={() => { setStatusFilter(undefined); setCustomerFilter(undefined); }}><AdvancedFilterField label="Estado"><Select allowClear placeholder="Todos los estados" value={statusFilter} onChange={setStatusFilter} options={Object.entries(labels).map(([value, [label]]) => ({ value, label }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Cliente"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los clientes" value={customerFilter} onChange={setCustomerFilter} options={options.data?.customers.map((customer) => ({ value: customer.code, label: `${customer.code} · ${customer.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => orders.refetch()} /></Tooltip><ModuleImportButton module="orders" permissions={permissions} /></Space></div>
    <Card className="section-card" title="Órdenes de pedido" extra={permissions.includes("orders.create") ? <Space wrap>{permissions.includes("sales.create") ? <Tooltip title={!options.data?.imageImport.cloudinaryConfigured ? "Cloudinary debe estar configurado para conservar la foto." : !options.data?.imageImport.providers.length ? "Configura OpenAI o Anthropic para leer imágenes." : undefined}><Button icon={<CameraOutlined />} disabled={!options.data?.imageImport.cloudinaryConfigured || !options.data?.imageImport.providers.length} onClick={() => setImageImportOpen(true)}>Desde foto fabricada</Button></Tooltip> : null}<Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Nuevo pedido</Button></Space> : null}>{orders.error ? <Alert type="error" showIcon message={orders.error.message} style={{ marginBottom: 16 }} /> : null}<Table rowKey="id" loading={orders.isLoading} columns={columns} dataSource={filteredOrders} expandable={{ expandedRowRender: (row) => <Table rowKey="id" size="small" sticky={false} pagination={false} columns={lineColumns} dataSource={row.lines} /> }} scroll={{ x: 1350 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32] }} locale={{ emptyText: <Empty description="Aún no hay pedidos registrados" /> }} /></Card>
    <Modal className="compact-form-modal" title={editing ? `Editar ${editing.number}` : "Nuevo pedido"} open={open} onCancel={() => { setOpen(false); setEditing(undefined); setQuickRange({}); }} onOk={() => form.submit()} okText={editing ? "Guardar cambios" : "Crear borrador"} confirmLoading={save.isPending} width={1180} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
        <div className="purchase-form-grid">{editing ? <Form.Item label="Número"><Input disabled value={editing.number} /></Form.Item> : null}<Form.Item name="customerId" label="Cliente" rules={[{ required: true }]}><CreatableSelect createLabel="Nuevo cliente" createDisabled={!permissions.includes("catalogs.manage")} onCreate={() => setQuickCustomerOpen(true)} showSearch optionFilterProp="label" onChange={(id) => changeCustomer(id)} options={options.data?.customers.map((customer) => ({ value: customer.id, label: `${customer.code} · ${customer.name}` }))} /></Form.Item><Form.Item name="fulfillment" label="Atención" rules={[{ required: true }]}><Select options={[{ value: "FROM_STOCK", label: "Desde stock" }, { value: "TO_PRODUCE", label: "Para producir" }]} /></Form.Item><Form.Item name="customerBrandId" label="Marca del cliente"><Select allowClear disabled={!selectedCustomerId} showSearch optionFilterProp="label" placeholder={selectedCustomerId ? "Sin marca" : "Selecciona primero el cliente"} options={customerBrands.map((brand) => ({ value: brand.id, label: `${brand.name}${brand.active === false ? " · Inactiva" : ""}` }))} /></Form.Item><Form.Item name="requestedAt" label="Fecha de pedido" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item><Form.Item name="promisedAt" label="Fecha prometida"><DatePicker style={{ width: "100%" }} /></Form.Item></div>
        <Form.List name="lines">{(fields, { add, remove }) => <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Typography.Title level={5} style={{ marginBottom: 0 }}>Productos solicitados</Typography.Title>
          <Card size="small" type="inner" title="Agregar por producto y rango de tallas">
            <div className="order-range-grid">
              <Form.Item label="Producto / color / grupo">
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Selecciona el producto"
                  value={quickRange.groupKey}
                  popupMatchSelectWidth={700}
                  onChange={(groupKey) => {
                    const group = variantGroups.find((item) => item.key === groupKey);
                    setQuickRange({ groupKey, fromVariantId: group?.variants[0]?.id, toVariantId: group?.variants.at(-1)?.id });
                  }}
                  options={variantGroups.map((group) => ({ value: group.key, label: group.label, title: group.label }))}
                />
              </Form.Item>
              <Form.Item label="Desde talla">
                <Select
                  disabled={!selectedVariantGroup}
                  value={quickRange.fromVariantId}
                  onChange={(fromVariantId) => setQuickRange((current) => ({ ...current, fromVariantId }))}
                  options={selectedVariantGroup?.variants.map((variant) => ({ value: variant.id, label: variant.size.code }))}
                />
              </Form.Item>
              <Form.Item label="Hasta talla">
                <Select
                  disabled={!selectedVariantGroup}
                  value={quickRange.toVariantId}
                  onChange={(toVariantId) => setQuickRange((current) => ({ ...current, toVariantId }))}
                  options={selectedVariantGroup?.variants.map((variant) => ({ value: variant.id, label: variant.size.code }))}
                />
              </Form.Item>
              <Button
                className="order-range-action"
                type="primary"
                icon={<PlusOutlined />}
                disabled={!selectedVariantGroup || !quickRange.fromVariantId || !quickRange.toVariantId}
                onClick={() => {
                  if (!selectedVariantGroup || !quickRange.fromVariantId || !quickRange.toVariantId) return;
                  const currentLines = (form.getFieldValue("lines") ?? []) as Partial<OrderForm["lines"][number]>[];
                  const variants = variantsInInclusiveRange(selectedVariantGroup.variants, quickRange.fromVariantId, quickRange.toVariantId);
                  const customerId = form.getFieldValue("customerId");
                  setRangeRows(variants.map((variant) => {
                    const existing = currentLines.find((line) => line.productVariantId === variant.id);
                    if (existing) return { variantId: variant.id, sku: variant.sku, sizeCode: variant.size.code, quantity: Number(existing.quantity ?? 0), unitPrice: Number(existing.unitPrice ?? 0), disabled: true };
                    return { variantId: variant.id, sku: variant.sku, sizeCode: variant.size.code, quantity: 1, unitPrice: priceFor(customerId, variant.id) ?? 0, disabled: false };
                  }));
                  setRangeModalOpen(true);
                }}
              >Agregar rango</Button>
            </div>
          </Card>
          {fields.map((field, index) => <Card size="small" key={field.key} title={`Línea ${index + 1}`} extra={fields.length > 1 ? <Button type="link" danger onClick={() => remove(field.name)}>Quitar</Button> : null}>
            <div className="order-line-grid">
              <Form.Item className="order-variant-field" name={[field.name, "productVariantId"]} label="Producto / talla / color" rules={[{ required: true }]}>
                <CreatableSelect
                  onChange={(id) => form.setFieldValue(["lines", field.name, "unitPrice"], priceFor(form.getFieldValue("customerId"), id))}
                  createLabel="Nuevo producto"
                  createDisabled={!permissions.includes("products.create")}
                  onCreate={() => setQuickProductOpen(true)}
                  showSearch
                  optionFilterProp="label"
                  popupMatchSelectWidth={800}
                  options={options.data?.variants.map((variant) => { const label = variantLabel(variant); return { value: variant.id, label, title: label }; })}
                />
              </Form.Item>
              <Form.Item name={[field.name, "quantity"]} label="Cantidad" rules={[{ required: true }]}><InputNumber min={0.001} precision={3} style={{ width: "100%" }} /></Form.Item>
              <Form.Item name={[field.name, "unitPrice"]} label="Precio unitario" rules={[{ required: true }]}><InputNumber min={0} precision={5} step={0.00001} prefix="S/" style={{ width: "100%" }} /></Form.Item>
              <div />
              <Form.Item name={[field.name, "fenceItemId"]} label="Cerco / vira"><Select allowClear showSearch optionFilterProp="label" placeholder="Sin cerco / vira" options={componentOptionsFor(index)} /></Form.Item>
              <Form.Item name={[field.name, "toeInsertItemId"]} label="Inserto de punta"><Select allowClear showSearch optionFilterProp="label" placeholder="Sin inserto" options={componentOptionsFor(index)} /></Form.Item>
              <Form.Item name={[field.name, "heelInsertItemId"]} label="Inserto de talón"><Select allowClear showSearch optionFilterProp="label" placeholder="Sin inserto" options={componentOptionsFor(index)} /></Form.Item>
            </div>
          </Card>)}
          <Button block icon={<PlusOutlined />} onClick={() => add({ quantity: 1, unitPrice: 0 })}>Agregar una variante manualmente</Button>
        </Space>}</Form.List>
        <Form.Item name="notes" label="Observaciones" style={{ marginTop: 16 }}><Input.TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
    <OrderRangeQuantitiesModal open={rangeModalOpen} rows={rangeRows} onCancel={() => setRangeModalOpen(false)} onOk={applyRangeRows} />
    <ContactQuickCreateModal kind="CUSTOMER" open={quickCustomerOpen} onCancel={() => setQuickCustomerOpen(false)} onCreated={(customer) => { form.setFieldValue("customerId", customer.id); changeCustomer(customer.id, customer.priceTier); setQuickCustomerOpen(false); }} />
    <ProductCreateModal open={quickProductOpen} onCancel={() => setQuickProductOpen(false)} onCreated={() => setQuickProductOpen(false)} />
    <OrderImageImportModal open={imageImportOpen} onCancel={() => setImageImportOpen(false)} customers={options.data?.customers ?? []} currencies={options.data?.currencies ?? []} componentItems={options.data?.componentItems ?? []} providers={options.data?.imageImport.providers ?? []} variants={options.data?.variants ?? []} />
  </>;
}
