"use client";

import { ArrowLeftOutlined, ReloadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Empty, Select, Space, Tooltip, Typography } from "antd";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import Decimal from "decimal.js";
import Link from "next/link";
import { useState } from "react";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { formatQuantity, formatUnitCost } from "@/lib/format/number";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";

type Movement = { id: string; type: string; quantity: string; unitCost: string; movementValue: string; balanceAfter: string; valueAfter: string; averageCostAfter: string; referenceType: string; postingSequence: string; postedAt: string; item: { code: string; name: string; unit: { symbol: string } }; warehouse: { code: string; name: string }; lot: { lotCode: string } | null };
type Options = { warehouses: { id: string; code: string; name: string }[]; items: { id: string; code: string; name: string; unit: { symbol: string } }[] };

async function api<T>(url: string): Promise<T> { const response = await fetch(url); const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo cargar el kardex."); return payload.data; }
const movementLabel: Record<string, string> = { PURCHASE_RECEIPT: "Compra", PRODUCTION_CONSUMPTION: "Consumo producción", PRODUCTION_OUTPUT: "Salida producción", SALES_DISPATCH: "Despacho", ADJUSTMENT_IN: "Ajuste de entrada", ADJUSTMENT_OUT: "Ajuste de salida", REVERSAL: "Reversa" };

export function KardexWorkspace() {
  const [itemId, setItemId] = useState<string>();
  const [warehouseId, setWarehouseId] = useState<string>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [movementType, setMovementType] = useState<string>();
  const options = useQuery({ queryKey: ["inventory-options"], queryFn: () => api<Options>("/api/v1/inventory/options") });
  const params = new URLSearchParams(); if (itemId) params.set("itemId", itemId); if (warehouseId) params.set("warehouseId", warehouseId);
  const movements = useQuery({ queryKey: ["kardex", itemId, warehouseId], queryFn: () => api<{ items: Movement[] }>(`/api/v1/inventory/kardex?${params}`) });
  const filteredMovements = (movements.data?.items ?? []).filter((movement) => !movementType || movement.type === movementType);
  const columns: ColumnsType<Movement> = [
    { title: "Sec.", dataIndex: "postingSequence", width: 80, fixed: "left" },
    { title: "Fecha", dataIndex: "postedAt", width: 150, render: (value) => dayjs(value).format("DD/MM/YYYY HH:mm") },
    { title: "Ítem", width: 230, render: (_, row) => <><strong>{row.item.code}</strong><br /><Typography.Text type="secondary">{row.item.name}</Typography.Text></> },
    { title: "Almacén", width: 160, render: (_, row) => `${row.warehouse.code} · ${row.warehouse.name}` },
    { title: "Movimiento", dataIndex: "type", width: 170, render: (value) => <Tag color={value.includes("OUT") || value.includes("CONSUMPTION") || value === "SALES_DISPATCH" ? "red" : "green"}>{movementLabel[value] ?? value}</Tag> },
    { title: "Lote", width: 120, render: (_, row) => row.lot?.lotCode ?? "—" },
    { title: "Cantidad", width: 120, align: "right", render: (_, row) => `${formatQuantity(row.quantity)} ${row.item.unit.symbol}` },
    { title: "Costo unit.", dataIndex: "unitCost", width: 120, align: "right", render: (value) => `S/ ${formatUnitCost(value)}` },
    { title: "Valor mov.", dataIndex: "movementValue", width: 130, align: "right", render: (value) => `S/ ${new Decimal(value).toFixed(2)}` },
    { title: "Saldo", dataIndex: "balanceAfter", width: 120, align: "right", render: (value) => formatQuantity(value) },
    { title: "Valor saldo", dataIndex: "valueAfter", width: 130, align: "right", render: (value) => `S/ ${new Decimal(value).toFixed(2)}` },
    { title: "Costo prom.", dataIndex: "averageCostAfter", width: 130, align: "right", render: (value) => `S/ ${formatUnitCost(value)}` },
  ];
  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Kardex valorizado" eyebrow="Trazabilidad" description="Movimientos inmutables ordenados por secuencia contable, con saldos y promedio ponderado." /><Space wrap className="module-actions"><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={[itemId, warehouseId, movementType].filter(Boolean).length} onClear={() => { setItemId(undefined); setWarehouseId(undefined); setMovementType(undefined); }}><AdvancedFilterField label="Ítem"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los ítems" value={itemId} onChange={setItemId} options={options.data?.items.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Almacén"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los almacenes" value={warehouseId} onChange={setWarehouseId} options={options.data?.warehouses.map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} · ${warehouse.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Movimiento"><Select allowClear placeholder="Todos los movimientos" value={movementType} onChange={setMovementType} options={Object.entries(movementLabel).map(([value, label]) => ({ value, label }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Link href="/dashboard/inventory"><Button icon={<ArrowLeftOutlined />}>Volver al almacén</Button></Link><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => movements.refetch()} /></Tooltip></Space></div>
    <Card className="section-card">{movements.error ? <Alert type="error" showIcon message={movements.error.message} style={{ marginBottom: 16 }} /> : null}<Table rowKey="id" loading={movements.isLoading} columns={columns} dataSource={filteredMovements} scroll={{ x: 1750 }} pagination={{ pageSize: 30 }} locale={{ emptyText: <Empty description="No hay movimientos para los filtros seleccionados" /> }} /></Card>
  </>;
}
