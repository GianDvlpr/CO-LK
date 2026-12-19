"use client";

import { RowActions } from "@/components/common/row-actions";
import { TableAction } from "@/components/common/table-action";
import { UnlockOutlined,
  AppstoreOutlined, CheckOutlined, DeleteOutlined, DownOutlined, EditOutlined, FileExcelOutlined,
  FilePdfOutlined, PlusOutlined, ReloadOutlined, RocketOutlined, UnorderedListOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, DatePicker, Divider, Dropdown, Empty, Form, Input, InputNumber, Segmented, Select, Space, Tooltip, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { FormInstance } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import Decimal from "decimal.js";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";
import { ProductionKanban } from "@/components/production/production-kanban";
import { productionBoardTransition } from "@/modules/production/domain/production-board";
import { remainingProductionTurnQuantities } from "@/modules/production/domain/production-sheet";
import { CreatableSelect } from "@/components/common/quick-create/creatable-select";
import { ItemQuickCreateModal } from "@/components/common/quick-create/item-quick-create";
import { WarehouseQuickCreateModal } from "@/components/common/quick-create/catalog-quick-create";
import { MachineQuickCreateModal } from "@/components/common/quick-create/machine-quick-create";
import { formatQuantity, QUANTITY_PRECISION } from "@/lib/format/number";
import { PdfPreviewModal, type PdfPreviewTarget } from "@/components/common/pdf-preview-modal";

type Material = { id: string; plannedQuantity: string; consumedQuantity: string; actualWasteQuantity: string; item: { code: string; name: string; unit: { symbol: string } } };
type SizeProgram = { productVariantId: string; sku?: string; size: string; color?: string; requestedPairs: number; producedPairs?: number };
type Turn = { date: string; quantities: { productVariantId: string; sku?: string; size: string; quantity: number }[]; observations?: string };
type ComponentValue = { itemId: string; componentType: "CERCO_VIRA" | "INSERTO_PUNTA" | "INSERTO_TALON" | "OTRO"; quantity: number; colorDetail?: string };
type BrandOption = { id: string; customerId: string; name: string; active?: boolean };
type SheetValues = {
  operatorName?: string; modelLogo?: string; brandColor?: string; customerBrandId?: string | null;
  sizeProgram: SizeProgram[];
  productionTurns: { date: Dayjs; quantities: { productVariantId: string; sku?: string; size: string; quantity: number }[]; observations?: string }[];
  components: ComponentValue[];
  dailyProduction: [];
};
type EditFormValues = SheetValues & { recipeVersionId?: string | null; secondaryRecipeVersionId?: string | null };
type Variant = {
  id: string; sku: string; productId: string;
  product: { id: string; code: string; matrixCode: string; name: string };
  size: { id: string; code: string; name: string; sortOrder: number };
  color: { id: string; code: string; name: string };
  secondaryColor?: { id: string; code: string; name: string };
};
export type Order = {
  id: string; number: string; targetType: "PRODUCT" | "INTERMEDIATE"; status: string; priority: number; recipeRuns: string; secondaryRecipeRuns?: string;
  plannedQuantity: string; producedQuantity: string; plannedAt?: string; productionTurns?: Turn[];
  laborTariff: string; energyTariff: string; waterTariff: string; machineryCost: string; outputLotCode?: string;
  machineEquipment?: string;
  salesOrders: { salesOrder: { id: string; number: string; customer: { id: string; name: string } } }[]; materialItem?: { id: string; code: string; name: string; unit: { symbol: string } };
  machine?: { id: string; code: string; name: string; type: string; status: string };
  warehouse: { code: string; name: string };
  productVariant?: Variant | null;
  outputItem?: { id: string; code: string; name: string; lotTrackingMode: string; unit: { symbol: string } } | null;
  recipeVersion?: { id: string; version: number; recipe: { code: string; name: string } } | null;
  secondaryRecipeVersion?: { id: string; version: number; recipe: { code: string; name: string } } | null;
  materials: Material[];
  components: { id: string; componentType: string; quantity: string; colorDetail?: string; item: { id: string; code: string; name: string; unit: { symbol: string } } }[];
  operatorName?: string; modelLogo?: string; brandColor?: string; sizeProgram?: SizeProgram[];
  customerBrandId?: string | null;
  customerBrand?: { id: string; name: string; active: boolean } | null;
};
type Options = {
  warehouses: { id: string; code: string; name: string }[];
  variants: Variant[];
  recipes: { id: string; productId: string; code: string; name: string; product: { id: string; code: string; name: string }; versions: { id: string; version: number; yieldQuantity: string; ingredients: { quantity: string; item: { id: string; code: string; name: string; unit: { symbol: string } } }[] }[] }[];
  intermediateRecipes: { id: string; code: string; name: string; outputItem: { id: string; code: string; name: string; lotTrackingMode: string; unit: { symbol: string } }; versions: { id: string; version: number; yieldQuantity: string; costStructure?: { laborTariff: string; energyTariff: string; waterTariff: string; machineryCost: string } | null; ingredients: { quantity: string; item: { id: string; code: string; name: string; unit: { symbol: string } } }[] }[] }[];
  machines: { id: string; code: string; name: string; type: string; status: string }[];
  materials: { id: string; code: string; name: string; type: string; unit: { symbol: string } }[];
  salesOrders: { id: string; number: string; fulfillment?: "FROM_STOCK" | "TO_PRODUCE"; customerBrandId?: string | null; customer: { id: string; name: string }; promisedAt?: string; lines: { id: string; productVariantId: string; fenceItemId?: string | null; toeInsertItemId?: string | null; heelInsertItemId?: string | null; quantity: string }[] }[];
  customerBrands: { id: string; customerId: string; name: string }[];
  operators: { id: string; name: string }[];
};
type PendingProductionOrder = {
  id: string;
  number: string;
  promisedAt?: string;
  customer: { id: string; name: string };
  pairs: string;
  missingRecipe: boolean;
};
type FormValues = SheetValues & {
  warehouseId: string; recipeVersionId?: string; secondaryRecipeVersionId?: string; salesOrderIds?: string[];
  materialItemId?: string; machineId?: string; priority: number; plannedAt?: Dayjs;
};
type IntermediateFormValues = { warehouseId: string; recipeVersionId: string; plannedQuantity: number; machineId?: string; priority: number; plannedAt?: Dayjs; operatorName?: string; outputLotCode?: string };
type CompleteValues = { producedQuantity?: number; outputs?: { productVariantId: string; quantity: number }[]; waste: { productionMaterialId: string; quantity: number }[] };

const componentLabels: Record<ComponentValue["componentType"], string> = {
  CERCO_VIRA: "Cerco / vira", INSERTO_PUNTA: "Inserto punta", INSERTO_TALON: "Inserto talón", OTRO: "Otro detalle",
};
const statuses: Record<string, [string, string]> = {
  DRAFT: ["Pendiente", "blue"], RELEASED: ["Pendiente", "gold"], IN_PROGRESS: ["En curso", "processing"], COMPLETED: ["Finalizada", "green"], CANCELLED: ["Cancelada", "default"],
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

function colorLabel(variant: Variant) {
  return variant.secondaryColor ? `${variant.color.name} / ${variant.secondaryColor.name}` : variant.color.name;
}

function colorPair(variant: Variant) {
  return `${variant.color.id}:${variant.secondaryColor?.id ?? ""}`;
}

function calculatePlannedRecipeConsumption(plannedPairs: number, recipes: (Options["recipes"][number] | undefined)[]) {
  if (plannedPairs <= 0) return [];
  const totals = new Map<string, { code: string; name: string; unit: string; quantity: Decimal }>();
  for (const recipe of recipes) {
    const version = recipe?.versions[0];
    if (!version) continue;
    const executions = new Decimal(plannedPairs).div(version.yieldQuantity);
    for (const ingredient of version.ingredients) {
      const current = totals.get(ingredient.item.id);
      const quantity = new Decimal(ingredient.quantity).mul(executions);
      totals.set(ingredient.item.id, {
        code: ingredient.item.code,
        name: ingredient.item.name,
        unit: ingredient.item.unit.symbol,
        quantity: (current?.quantity ?? new Decimal(0)).add(quantity).toDecimalPlaces(6),
      });
    }
  }
  return Array.from(totals.values()).sort((left, right) => left.name.localeCompare(right.name));
}

function FieldSlot() { return null; }

function ProductionDetailsFields({ form, variants, materials, operators, customerBrands = [], structureLocked = false, canCreateItem = false }: { form: FormInstance; variants: Variant[]; materials: Options["materials"]; operators: Options["operators"]; customerBrands?: BrandOption[]; structureLocked?: boolean; canCreateItem?: boolean }) {
  const program = (Form.useWatch("sizeProgram", form) ?? []) as SizeProgram[];
  const [quickComponentIndex, setQuickComponentIndex] = useState<number>();
  const [anchorPair, setAnchorPair] = useState<string>();
  const selectedBrandId = Form.useWatch("customerBrandId", form) as string | undefined;
  const firstVariant = variants.find((item) => item.id === program.find((item) => item?.productVariantId)?.productVariantId);
  const pairOptions = Array.from(new Set(variants.map((item) => colorPair(item)))).map((pair) => {
    const sample = variants.find((item) => colorPair(item) === pair)!;
    return { value: pair, label: sample.secondaryColor ? `C1 ${sample.color.name} · C2 ${sample.secondaryColor.name}` : `C1 ${sample.color.name} · Monocolor` };
  });
  const activePair = firstVariant ? colorPair(firstVariant) : (anchorPair ?? pairOptions[0]?.value);
  const gridVariants = variants.filter((item) => colorPair(item) === activePair).sort((left, right) => (left.size.sortOrder - right.size.sortOrder) || left.size.name.localeCompare(right.size.name, "es", { numeric: true }));
  const programmedVariants = program.map((item) => variants.find((variant) => variant.id === item?.productVariantId)).filter((item): item is Variant => Boolean(item));

  function updateProgram(variant: Variant, pairs: number) {
    const current = (form.getFieldValue("sizeProgram") ?? []) as SizeProgram[];
    const rest = current.filter((item) => item?.productVariantId !== variant.id);
    const next = pairs > 0 ? [...rest, { productVariantId: variant.id, sku: variant.sku, size: variant.size.name, color: colorLabel(variant), requestedPairs: pairs }] : rest;
    form.setFieldValue("sizeProgram", next);
  }

  return <>
    <Form.Item name="sizeProgram" noStyle><FieldSlot /></Form.Item>
    <Divider titlePlacement="left">Datos técnicos</Divider>
    <div className="purchase-form-grid">
      <Form.Item name="operatorName" label="Operario"><Select allowClear showSearch optionFilterProp="label" placeholder="Selecciona un operario" options={operators.map((operator) => ({ value: operator.name, label: operator.name }))} /></Form.Item>
      <Form.Item name="customerBrandId" label="Logo / marca registrado" tooltip="Logos/marcas registrados del cliente de los pedidos seleccionados."><Select allowClear showSearch optionFilterProp="label" placeholder={customerBrands.length ? "Selecciona un logo/marca" : "Sin logos/marcas registrados"} onChange={(id) => { const brand = customerBrands.find((item) => item.id === id); if (brand) form.setFieldValue("modelLogo", brand.name); }} options={customerBrands.map((brand) => ({ value: brand.id, label: brand.active === false ? `${brand.name} · inactiva` : brand.name }))} /></Form.Item>
      <Form.Item name="modelLogo" label="Logo / marca" hidden={Boolean(selectedBrandId)}><Input maxLength={150} /></Form.Item>
      <Form.Item name="brandColor" label="Color de marca"><Input maxLength={150} /></Form.Item>
    </div>

    <Divider titlePlacement="left">Programación de pares por talla</Divider>
    {firstVariant ? <Alert type="info" showIcon message={`${firstVariant.product.matrixCode} · C1 ${firstVariant.color.name}${firstVariant.secondaryColor ? ` · C2 ${firstVariant.secondaryColor.name}` : " · Monocolor"}`} style={{ marginBottom: 12 }} /> : null}
    {pairOptions.length ? <>
      <Form.Item label="Combinación de colores" style={{ maxWidth: 420 }} tooltip="El cuadro muestra las tallas de una sola combinación C1/C2 por orden.">
        <Select disabled={structureLocked || Boolean(firstVariant)} value={activePair} onChange={setAnchorPair} options={pairOptions.map((option) => ({ ...option, label: option.label }))} />
      </Form.Item>
      <div className="size-grid-modal">
        {gridVariants.map((variant) => {
          const entry = program.find((item) => item?.productVariantId === variant.id);
          const value = entry ? Number(entry.requestedPairs) : 0;
          return <div key={variant.id} className="size-grid-cell">
            <strong className="size-grid-size">Talla {variant.size.name}</strong>
            <Typography.Text type="secondary" ellipsis={{ tooltip: variant.sku }} className="size-grid-sku">{variant.sku}</Typography.Text>
            <InputNumber min={0} precision={0} disabled={structureLocked} value={value || undefined} onChange={(next) => updateProgram(variant, next ?? 0)} placeholder="0" aria-label={`Pares talla ${variant.size.name}`} style={{ width: "100%" }} />
          </div>;
        })}
      </div>
    </> : <Alert type="warning" showIcon message="No hay tallas disponibles para programar." />}

    <Divider titlePlacement="left">Componentes integrados</Divider>
    <Form.List name="components">
      {(fields, { add, remove }) => <Space direction="vertical" style={{ width: "100%" }}>
        {fields.map((field) => <div key={field.key} className="purchase-form-grid">
          <Form.Item {...field} name={[field.name, "componentType"]} label="Componente" rules={[{ required: true }]}><Select disabled={structureLocked} options={Object.entries(componentLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item {...field} name={[field.name, "itemId"]} label="Artículo" tooltip="Ítem de almacén: materia prima, merma o componente." rules={[{ required: true }]}><CreatableSelect createLabel="Nuevo artículo" createDisabled={!canCreateItem || structureLocked} onCreate={() => setQuickComponentIndex(field.name)} disabled={structureLocked} showSearch optionFilterProp="label" options={materials.map((item) => ({ value: item.id, label: `${item.code} · ${item.name} · ${item.unit.symbol}` }))} /></Form.Item>
          <Form.Item {...field} name={[field.name, "quantity"]} label="Cantidad total" rules={[{ required: true }]}><InputNumber disabled={structureLocked} min={0.001} precision={QUANTITY_PRECISION} style={{ width: "100%" }} /></Form.Item>
          <Form.Item {...field} name={[field.name, "colorDetail"]} label="Color / detalle"><Input disabled={structureLocked} maxLength={150} suffix={!structureLocked ? <Button danger type="text" size="small" icon={<DeleteOutlined />} onClick={() => remove(field.name)} /> : undefined} /></Form.Item>
        </div>)}
        {!structureLocked ? <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ componentType: "OTRO", quantity: 1 })}>Agregar componente opcional</Button> : null}
      </Space>}
    </Form.List>

    <Divider titlePlacement="left">Control de producción por turno</Divider>
    <Form.List name="productionTurns">
      {(fields, { add, remove }) => <Space direction="vertical" style={{ width: "100%" }}>
        {fields.map((field, turnIndex) => <Card key={field.key} size="small" title={`Turno ${turnIndex + 1}`} extra={<Button danger type="text" icon={<DeleteOutlined />} onClick={() => remove(field.name)}>Quitar</Button>}>
          <Form.Item {...field} name={[field.name, "date"]} label="Fecha" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item>
          <Form.List name={[field.name, "quantities"]}>
            {(quantityFields) => <div className="purchase-form-grid">{quantityFields.map((quantityField) => {
              const variantId = form.getFieldValue(["productionTurns", field.name, "quantities", quantityField.name, "productVariantId"]);
              const variant = variants.find((item) => item.id === variantId);
              return <div key={quantityField.key} style={{ display: "contents" }}>
                <Form.Item name={[quantityField.name, "productVariantId"]} hidden><Input /></Form.Item>
                <Form.Item name={[quantityField.name, "sku"]} hidden><Input /></Form.Item>
                <Form.Item name={[quantityField.name, "size"]} hidden><Input /></Form.Item>
                <Form.Item {...quantityField} name={[quantityField.name, "quantity"]} label={variant ? `Talla ${variant.size.name}` : "Cantidad"} rules={[{ required: true }]}>
                  <InputNumber min={0} precision={0} style={{ width: "100%" }} />
                </Form.Item>
              </div>;
            })}</div>}
          </Form.List>
          <Form.Item {...field} name={[field.name, "observations"]} label="Observaciones / incidencias"><Input.TextArea rows={2} maxLength={500} /></Form.Item>
        </Card>)}
        <Button type="dashed" icon={<PlusOutlined />} disabled={!programmedVariants.length} onClick={() => add({ date: dayjs(), quantities: remainingProductionTurnQuantities(program, form.getFieldValue("productionTurns") ?? []) })}>Agregar turno</Button>
      </Space>}
    </Form.List>
    <ItemQuickCreateModal open={quickComponentIndex !== undefined} defaultType="RAW_MATERIAL" onCancel={() => setQuickComponentIndex(undefined)} onCreated={(item) => { if (quickComponentIndex !== undefined) form.setFieldValue(["components", quickComponentIndex, "itemId"], item.id); setQuickComponentIndex(undefined); }} />
  </>;
}

function sheetPayload(values: SheetValues) {
  return {
    ...values,
    customerBrandId: values.customerBrandId ?? null,
    productionTurns: (values.productionTurns ?? []).map((turn) => ({ ...turn, date: turn.date.format("YYYY-MM-DD") })),
    components: values.components ?? [], sizeProgram: values.sizeProgram ?? [], dailyProduction: [],
  };
}

function orderToSheet(order: Order, variants: Variant[]): SheetValues {
  if (!order.productVariant) throw new Error("La orden de insumo elaborado no usa programación por talla.");
  const orderVariant = order.productVariant;
  const productVariants = variants.filter((variant) => variant.product.id === orderVariant.product.id);
  const sizeProgram = (order.sizeProgram ?? []).map((item) => {
    if (item.productVariantId) return item;
    const variant = productVariants.find((candidate) => candidate.size.name.replace(/^Talla\s+/i, "") === item.size.replace(/^Talla\s+/i, "") && (!item.color || colorLabel(candidate).toLocaleUpperCase() === item.color.toLocaleUpperCase()));
    return variant ? { ...item, productVariantId: variant.id, sku: variant.sku, size: variant.size.name, color: colorLabel(variant) } : null;
  }).filter((item): item is SizeProgram => Boolean(item));
  return {
    operatorName: order.operatorName, modelLogo: order.modelLogo, brandColor: order.brandColor,
    customerBrandId: order.customerBrandId ?? undefined,
    sizeProgram,
    productionTurns: (order.productionTurns ?? []).map((turn) => ({ ...turn, date: dayjs(turn.date) })),
    components: order.components.map((component) => ({ itemId: component.item.id, componentType: component.componentType as ComponentValue["componentType"], quantity: Number(component.quantity), colorDetail: component.colorDetail })),
    dailyProduction: [],
  };
}

export function ProductionWorkspace({ permissions }: { permissions: string[] }) {
  const searchParams = useSearchParams();
  const requestedRecipeVersionId = searchParams.get("recipeVersionId") ?? undefined;
  const requestedSalesOrderId = searchParams.get("salesOrderId") ?? undefined;
  const requestedIntermediate = searchParams.get("target") === "INTERMEDIATE";
  const queryClient = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(requestedRecipeVersionId || requestedSalesOrderId) && !requestedIntermediate);
  const [intermediateOpen, setIntermediateOpen] = useState(Boolean(requestedRecipeVersionId) && requestedIntermediate);
  const [editOrder, setEditOrder] = useState<Order>();
  const [completeOrder, setCompleteOrder] = useState<Order>();
  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewTarget | null>(null);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>();
  const [targetFilter, setTargetFilter] = useState<Order["targetType"]>();
  const [machineFilter, setMachineFilter] = useState<string>();
  const [form] = Form.useForm<FormValues>();
  const [intermediateForm] = Form.useForm<IntermediateFormValues>();
  const [quickWarehouseOpen, setQuickWarehouseOpen] = useState(false);
  const [quickMachineOpen, setQuickMachineOpen] = useState(false);
  const [quickMaterialOpen, setQuickMaterialOpen] = useState(false);
  const [editForm] = Form.useForm<EditFormValues>();
  const [completeForm] = Form.useForm<CompleteValues>();
  const recipeVersionId = Form.useWatch("recipeVersionId", form);
  const secondaryRecipeVersionId = Form.useWatch("secondaryRecipeVersionId", form);
  const program = (Form.useWatch("sizeProgram", form) ?? []) as SizeProgram[];
  const completeOutputs = Form.useWatch("outputs", completeForm) ?? [];
  const editRecipeVersionId = Form.useWatch("recipeVersionId", editForm);
  const intermediateRecipeVersionId = Form.useWatch("recipeVersionId", intermediateForm);
  const intermediatePlannedQuantity = Form.useWatch("plannedQuantity", intermediateForm) ?? 0;
  const orders = useQuery({ queryKey: ["production"], queryFn: () => api<{ items: Order[] }>("/api/v1/production") });
  const pendingOrders = useQuery({ queryKey: ["production-pending-orders"], queryFn: () => api<{ items: PendingProductionOrder[] }>("/api/v1/production/pending-orders") });
  const filteredOrders = (orders.data?.items ?? []).filter((order) => matchesSearch(search, order.number, order.productVariant?.sku, order.productVariant?.product.name, order.outputItem?.code, order.outputItem?.name, order.machine?.name, order.machineEquipment) && (!statusFilter || order.status === statusFilter) && (!targetFilter || order.targetType === targetFilter) && (!machineFilter || order.machine?.id === machineFilter));
  const machineOptions = Array.from(new Map((orders.data?.items ?? []).flatMap((order) => order.machine ? [[order.machine.id, order.machine] as const] : [])).values());
  const options = useQuery({
    queryKey: ["production-options"],
    queryFn: () => api<Options>("/api/v1/production/options"),
    enabled: open || intermediateOpen || Boolean(editOrder),
  });
  const selectedRecipe = options.data?.recipes.find((recipe) => recipe.versions[0]?.id === recipeVersionId);
  const secondaryRecipe = options.data?.recipes.find((recipe) => recipe.versions[0]?.id === secondaryRecipeVersionId);
  const editVariants = editOrder?.productVariant ? options.data?.variants.filter((variant) => variant.product.id === editOrder.productVariant!.product.id) ?? [] : [];
  const selectedIntermediateRecipe = options.data?.intermediateRecipes.find((recipe) => recipe.versions[0]?.id === intermediateRecipeVersionId);
  const selectedIntermediateVersion = selectedIntermediateRecipe?.versions[0];
  const intermediateRuns = selectedIntermediateVersion && Number(selectedIntermediateVersion.yieldQuantity) > 0 ? new Decimal(intermediatePlannedQuantity || 0).div(selectedIntermediateVersion.yieldQuantity) : new Decimal(0);
  const intermediateDirectCost = selectedIntermediateVersion?.costStructure ? new Decimal(selectedIntermediateVersion.costStructure.laborTariff).add(selectedIntermediateVersion.costStructure.energyTariff).add(selectedIntermediateVersion.costStructure.waterTariff).add(selectedIntermediateVersion.costStructure.machineryCost).mul(intermediateRuns) : new Decimal(0);
  useEffect(() => {
    if (requestedIntermediate && selectedIntermediateVersion && !intermediateForm.getFieldValue("plannedQuantity")) intermediateForm.setFieldValue("plannedQuantity", Number(selectedIntermediateVersion.yieldQuantity));
  }, [intermediateForm, requestedIntermediate, selectedIntermediateVersion]);
  const selectedSalesOrderIds = Form.useWatch("salesOrderIds", form) ?? [];
  const selectedOrderLineVariantIds = new Set((options.data?.salesOrders ?? []).filter((order) => selectedSalesOrderIds.includes(order.id)).flatMap((order) => order.lines.map((line) => line.productVariantId)));
  const allowedVariants = selectedRecipe ? options.data?.variants.filter((variant) => variant.product.id === selectedRecipe.product.id) ?? [] : selectedOrderLineVariantIds.size ? options.data?.variants.filter((variant) => selectedOrderLineVariantIds.has(variant.id)) ?? [] : [];
  const firstProgramVariant = allowedVariants.find((variant) => variant.id === program.find((item) => item?.productVariantId)?.productVariantId);
  const selectedCustomerIds = [...new Set((options.data?.salesOrders ?? []).filter((order) => selectedSalesOrderIds.includes(order.id)).map((order) => order.customer.id))];
  const createBrands = selectedCustomerIds.length === 1 ? (options.data?.customerBrands ?? []).filter((brand) => brand.customerId === selectedCustomerIds[0]) : [];
  const editCustomerIds = [...new Set((editOrder?.salesOrders ?? []).map((link) => link.salesOrder.customer.id))];
  const editActiveBrands = editCustomerIds.length === 1 ? (options.data?.customerBrands ?? []).filter((brand) => brand.customerId === editCustomerIds[0]) : [];
  const editBrands: BrandOption[] = [...editActiveBrands];
  if (editOrder?.customerBrand && editCustomerIds.length === 1 && !editBrands.some((brand) => brand.id === editOrder.customerBrand!.id)) editBrands.push({ ...editOrder.customerBrand, customerId: editCustomerIds[0] });
  const plannedPairs = program.reduce((sum, item) => sum + Number(item?.requestedPairs ?? 0), 0);
  const plannedRecipeConsumption = calculatePlannedRecipeConsumption(plannedPairs, [selectedRecipe, secondaryRecipe]);
  const appliedPreselection = useRef(false);
  const editPreparedOrderId = useRef<string | undefined>(undefined);
  const refresh = async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["production"] }), queryClient.invalidateQueries({ queryKey: ["production-pending-orders"] }), queryClient.invalidateQueries({ queryKey: ["production-options"], refetchType: "none" }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["kardex"] }), queryClient.invalidateQueries({ queryKey: ["calendar"] }), queryClient.invalidateQueries({ queryKey: ["orders"] })]); };
  const pendingProductionOrders = pendingOrders.data?.items ?? [];
  const openProductionForOrder = (salesOrderId: string) => {
    appliedPreselection.current = false;
    setOpen(true);
    router.replace(`/dashboard/production?salesOrderId=${salesOrderId}`);
  };

  const openEdit = (order: Order) => {
    editPreparedOrderId.current = undefined;
    setEditOrder(order);
  };

  useEffect(() => {
    if (!editOrder || !options.data || editPreparedOrderId.current === editOrder.id) return;
    editForm.setFieldsValue({ ...orderToSheet(editOrder, options.data.variants), recipeVersionId: editOrder.recipeVersion?.id ?? null, secondaryRecipeVersionId: editOrder.secondaryRecipeVersion?.id ?? null });
    editPreparedOrderId.current = editOrder.id;
  }, [editForm, editOrder, options.data]);

  const create = useMutation({ mutationFn: (values: FormValues) => api("/api/v1/production", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...sheetPayload(values), warehouseId: values.warehouseId, recipeVersionId: values.recipeVersionId, secondaryRecipeVersionId: values.secondaryRecipeVersionId, salesOrderIds: values.salesOrderIds ?? [], materialItemId: values.materialItemId, machineId: values.machineId, priority: values.priority, plannedAt: values.plannedAt?.format("YYYY-MM-DD") }) }), onSuccess: async () => { toast.success("Orden creada en estado pendiente."); setOpen(false); form.resetFields(); if (requestedSalesOrderId) router.replace("/dashboard/production"); await refresh(); }, onError: (error) => toast.error(error.message) });
  const createIntermediate = useMutation({ mutationFn: (values: IntermediateFormValues) => api("/api/v1/production", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, targetType: "INTERMEDIATE", plannedAt: values.plannedAt?.format("YYYY-MM-DD") }) }), onSuccess: async () => { toast.success("Orden de insumo elaborado creada en estado pendiente."); setIntermediateOpen(false); intermediateForm.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });
  const update = useMutation({ mutationFn: ({ id, values }: { id: string; values: EditFormValues }) => api(`/api/v1/production/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...sheetPayload(values), ...(editOrder?.status === "DRAFT" ? { recipeVersionId: values.recipeVersionId ?? null, secondaryRecipeVersionId: values.secondaryRecipeVersionId ?? null } : {}) }) }), onSuccess: async () => { toast.success("Orden de producción actualizada."); setEditOrder(undefined); editForm.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });
  const transition = useMutation({ mutationFn: ({ id, action, body }: { id: string; action: string; body?: object }) => api(`/api/v1/production/${id}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }), onSuccess: async (_, variables) => { toast.success(variables.action === "release" ? "Materiales reservados." : variables.action === "start" ? "Orden iniciada y materiales descontados." : "Producción finalizada e ingresada al almacén."); setCompleteOrder(undefined); completeForm.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });
  const startFromBoard = useMutation({ mutationFn: async (order: Order) => { if (order.status === "DRAFT") await api(`/api/v1/production/${order.id}/release`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); return api(`/api/v1/production/${order.id}/start`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); }, onSuccess: async () => { toast.success("Orden iniciada y materiales descontados del kardex."); await refresh(); }, onError: (error) => toast.error(error.message) });

  const loadSalesOrders = useCallback((salesOrderIds: string[], nextRecipeVersionId?: string) => {
    if (!salesOrderIds.length) return form.setFieldsValue({ sizeProgram: [], productionTurns: [], components: [], customerBrandId: undefined, modelLogo: undefined });
    const activeRecipe = options.data?.recipes.find((recipe) => recipe.versions[0]?.id === (nextRecipeVersionId ?? recipeVersionId));
    const selectedOrders = options.data?.salesOrders.filter((item) => salesOrderIds.includes(item.id)) ?? [];
    const orderVariantIds = new Set(selectedOrders.flatMap((salesOrder) => salesOrder.lines.map((line) => line.productVariantId)));
    const activeVariants = activeRecipe ? options.data?.variants.filter((variant) => variant.product.id === activeRecipe.product.id) ?? [] : options.data?.variants.filter((variant) => orderVariantIds.has(variant.id)) ?? [];
    const candidates = selectedOrders.flatMap((salesOrder) => salesOrder.lines.map((line) => ({ salesOrder, line, variant: activeVariants.find((variant) => variant.id === line.productVariantId) }))).filter((item): item is { salesOrder: Options["salesOrders"][number]; line: Options["salesOrders"][number]["lines"][number]; variant: Variant } => Boolean(item.variant));
    if (!candidates.length) return toast.error(activeRecipe ? "El pedido no tiene variantes del producto seleccionado." : "El pedido no tiene variantes disponibles.");
    const first = candidates[0];
    const signature = (item: typeof first) => [colorPair(item.variant), item.salesOrder.customerBrandId ?? "", item.line.fenceItemId ?? "", item.line.toeInsertItemId ?? "", item.line.heelInsertItemId ?? ""].join("|");
    const compatible = candidates.filter((item) => signature(item) === signature(first));
    const compatibleOrderIds = [...new Set(compatible.map((item) => item.salesOrder.id))];
    if (compatibleOrderIds.length !== salesOrderIds.length) form.setFieldValue("salesOrderIds", compatibleOrderIds);
    const grouped = new Map<string, SizeProgram>();
    for (const { line, variant } of compatible) {
      const current = grouped.get(variant.id);
      grouped.set(variant.id, { productVariantId: variant.id, sku: variant.sku, size: variant.size.name, color: colorLabel(variant), requestedPairs: Number(line.quantity) + Number(current?.requestedPairs ?? 0) });
    }
    const totalQuantity = compatible.reduce((total, item) => total + Number(item.line.quantity), 0);
    const components: ComponentValue[] = [
      first.line.fenceItemId ? { itemId: first.line.fenceItemId, componentType: "CERCO_VIRA", quantity: totalQuantity } : null,
      first.line.toeInsertItemId ? { itemId: first.line.toeInsertItemId, componentType: "INSERTO_PUNTA", quantity: totalQuantity } : null,
      first.line.heelInsertItemId ? { itemId: first.line.heelInsertItemId, componentType: "INSERTO_TALON", quantity: totalQuantity } : null,
    ].filter((item): item is ComponentValue => item !== null);
    const selectedBrand = options.data?.customerBrands.find((brand) => brand.id === first.salesOrder.customerBrandId);
    form.setFieldsValue({ sizeProgram: Array.from(grouped.values()).sort((a, b) => Number(a.size) - Number(b.size)), productionTurns: [], components, customerBrandId: first.salesOrder.customerBrandId ?? undefined, modelLogo: selectedBrand?.name });
    if (compatible.length !== candidates.length) toast.info("Las líneas con otra combinación de color, marca o adiciones deberán producirse en otra orden.");
  }, [form, recipeVersionId, options.data?.recipes, options.data?.variants, options.data?.salesOrders, options.data?.customerBrands]);

  const onRecipeChange = (nextRecipeVersionId?: string) => {
    form.setFieldsValue({ secondaryRecipeVersionId: undefined, salesOrderIds: [], sizeProgram: [], productionTurns: [], customerBrandId: undefined });
    if (requestedSalesOrderId && !appliedPreselection.current) {
      form.setFieldValue("salesOrderIds", [requestedSalesOrderId]);
      loadSalesOrders([requestedSalesOrderId], nextRecipeVersionId);
      appliedPreselection.current = true;
    }
  };

  useEffect(() => {
    if (!open || !requestedSalesOrderId || appliedPreselection.current) return;
    const preselectable = options.data?.salesOrders.some((order) => order.id === requestedSalesOrderId && order.lines.length);
    if (!preselectable) return;
    if (options.data?.recipes.length && !recipeVersionId) return;
    form.setFieldValue("salesOrderIds", [requestedSalesOrderId]);
    loadSalesOrders([requestedSalesOrderId], recipeVersionId);
    appliedPreselection.current = true;
  }, [open, requestedSalesOrderId, recipeVersionId, options.data?.salesOrders, options.data?.recipes, form, loadSalesOrders]);

  const openCompletion = (order: Order) => {
    const waste = order.materials.map((material) => ({ productionMaterialId: material.id, quantity: Number(material.actualWasteQuantity ?? 0) }));
    if (order.targetType === "INTERMEDIATE") {
      setCompleteOrder(order);
      completeForm.setFieldsValue({ producedQuantity: Number(order.plannedQuantity), outputs: [], waste });
      return;
    }
    if (!order.productVariant) return toast.error("La orden no tiene una variante de producto válida.");
    const scheduled = order.sizeProgram ?? [];
    const turnTotals = new Map<string, number>();
    for (const turn of order.productionTurns ?? []) for (const item of turn.quantities) turnTotals.set(item.productVariantId, (turnTotals.get(item.productVariantId) ?? 0) + Number(item.quantity));
    const outputs = scheduled.length ? scheduled.map((item) => ({ productVariantId: item.productVariantId, quantity: turnTotals.get(item.productVariantId) || Number(item.requestedPairs) })) : [{ productVariantId: order.productVariant.id, quantity: Number(order.plannedQuantity) }];
    setCompleteOrder(order); completeForm.setFieldsValue({ outputs, waste });
  };

  const columns: ColumnsType<Order> = [
    { title: "Orden", dataIndex: "number", width: 135, render: (value, row) => <><strong>{value}</strong><br /><Tag color={row.priority === 1 ? "red" : row.priority === 2 ? "gold" : "blue"}>Prioridad {row.priority}</Tag></> },
    { title: "Pedidos", width: 180, render: (_, row) => row.salesOrders.length ? row.salesOrders.map((link) => link.salesOrder.number).join(", ") : "—" },
    { title: "Resultado", width: 300, render: (_, row) => row.targetType === "INTERMEDIATE" && row.outputItem ? <><Tag color="purple">Insumo elaborado</Tag><br /><strong>{row.outputItem.code} · {row.outputItem.name}</strong><br /><Typography.Text type="secondary">Receta {row.recipeVersion?.recipe.code ?? "sin asignar"} · {formatQuantity(row.recipeRuns)} ejecuciones</Typography.Text></> : row.productVariant ? <><Tag color="blue">Producto terminado</Tag><br /><strong>{row.productVariant.product.code} · {row.productVariant.product.name}</strong><br /><Typography.Text type="secondary">Matriz {row.productVariant.product.matrixCode} · {colorLabel(row.productVariant)} · Tallas {(row.sizeProgram ?? []).map((item) => item.size).join(", ")}{row.recipeVersion ? "" : " · Sin formulación"}</Typography.Text></> : "—" },
    { title: "Máquina", width: 180, render: (_, row) => row.machine ? `${row.machine.code} · ${row.machine.name}` : "—" },
    { title: "Planificado", dataIndex: "plannedQuantity", width: 120, align: "right", render: (value, row) => `${new Decimal(value).toFixed(row.targetType === "INTERMEDIATE" ? 3 : 0)} ${row.targetType === "INTERMEDIATE" ? row.outputItem?.unit.symbol ?? "und." : "pares"}` },
    { title: "Producido", dataIndex: "producedQuantity", width: 120, align: "right", render: (value, row) => `${new Decimal(value).toFixed(row.targetType === "INTERMEDIATE" ? 3 : 0)} ${row.targetType === "INTERMEDIATE" ? row.outputItem?.unit.symbol ?? "und." : "pares"}` },
    { title: "Estado", dataIndex: "status", width: 115, render: (value) => { const [label, color] = statuses[value] ?? [value, "default"]; return <Tag color={color}>{label}</Tag>; } },
    { title: "Acciones", fixed: "right", width: 150, render: (_, row) => <RowActions>
      {row.targetType === "PRODUCT" ? <><TableAction label="Descargar Excel" icon={<FileExcelOutlined />} href={`/api/v1/production/${row.id}/export?format=xlsx`} /><TableAction label="Vista previa" icon={<FilePdfOutlined />} onClick={() => setPdfPreview({ title: `Orden de producción ${row.number}`, downloadUrl: `/api/v1/production/${row.id}/export?format=pdf` })} /></> : null}
      {row.targetType === "PRODUCT" && row.productVariant && permissions.includes("production.create") && !["COMPLETED", "CANCELLED"].includes(row.status) ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => openEdit(row)} /> : null}
      {row.status === "DRAFT" && permissions.includes("production.release") ? <TableAction label="Liberar" icon={<UnlockOutlined />} onClick={() => Modal.confirm({ title: `¿Liberar ${row.number}?`, content: "Se validará y reservará el stock de formulaciones y componentes.", okText: "Liberar", onOk: () => transition.mutateAsync({ id: row.id, action: "release" }) })} /> : null}
      {row.status === "RELEASED" && permissions.includes("production.start") ? <TableAction label="Iniciar" type="primary" icon={<RocketOutlined />} onClick={() => Modal.confirm({ title: `¿Iniciar ${row.number}?`, content: "Se descontarán del kardex los materiales y componentes reservados.", okText: "Iniciar", onOk: () => transition.mutateAsync({ id: row.id, action: "start" }) })} /> : null}
      {row.status === "IN_PROGRESS" && permissions.includes("production.complete") ? <TableAction label="Finalizar" type="primary" icon={<CheckOutlined />} onClick={() => openCompletion(row)} /> : null}
    </RowActions> },
  ];
  const materialColumns: ColumnsType<Material> = [
    { title: "Código", render: (_, row) => <strong>{row.item.code}</strong> }, { title: "Material / componente", render: (_, row) => row.item.name },
    { title: "Planificado", align: "right", render: (_, row) => `${formatQuantity(row.plannedQuantity)} ${row.item.unit.symbol}` },
    { title: "Consumido", align: "right", render: (_, row) => `${formatQuantity(row.consumedQuantity)} ${row.item.unit.symbol}` },
    { title: "Merma real", align: "right", render: (_, row) => `${formatQuantity(row.actualWasteQuantity ?? 0)} ${row.item.unit.symbol}` },
  ];

  const moveOrder = (order: Order, targetStatus: string) => {
    if (transition.isPending || startFromBoard.isPending) return toast.info("Espera a que termine el movimiento anterior.");
    if (targetStatus === "IN_PROGRESS" && ["DRAFT", "RELEASED"].includes(order.status)) {
      const required = order.status === "DRAFT" ? ["production.release", "production.start"] : ["production.start"];
      if (required.some((permission) => !permissions.includes(permission))) return toast.error("No tienes permiso para iniciar esta orden.");
      return Modal.confirm({ title: `¿Iniciar ${order.number}?`, content: "Se reservarán y consumirán los materiales necesarios, actualizando el kardex.", okText: "Iniciar y mover", onOk: () => startFromBoard.mutateAsync(order) });
    }
    const boardTransition = productionBoardTransition(order.status, targetStatus);
    if (!boardTransition) return toast.info("Las órdenes deben avanzar una etapa a la vez.");
    if (!permissions.includes(boardTransition.permission)) return toast.error("No tienes permiso para realizar esta transición.");
    openCompletion(order);
  };

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Producción" eyebrow="Manufactura" description="Órdenes de fabricación por producto, formulación, talla y turno." /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar orden, producto, SKU o máquina" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={[statusFilter, targetFilter, machineFilter].filter(Boolean).length} onClear={() => { setStatusFilter(undefined); setTargetFilter(undefined); setMachineFilter(undefined); }}><AdvancedFilterField label="Estado"><Select allowClear placeholder="Todos los estados" value={statusFilter} onChange={setStatusFilter} options={Object.entries(statuses).map(([value, [label]]) => ({ value, label }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Resultado"><Select allowClear placeholder="Todos los resultados" value={targetFilter} onChange={setTargetFilter} options={[{ value: "PRODUCT", label: "Producto terminado" }, { value: "INTERMEDIATE", label: "Insumo elaborado" }]} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Máquina"><Select allowClear showSearch optionFilterProp="label" placeholder="Todas las máquinas" value={machineFilter} onChange={setMachineFilter} options={machineOptions.map((machine) => ({ value: machine.id, label: `${machine.code} · ${machine.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Segmented value={viewMode} onChange={(value) => setViewMode(value as "list" | "board")} options={[{ value: "list", label: "Lista", icon: <UnorderedListOutlined /> }, { value: "board", label: "Tablero", icon: <AppstoreOutlined /> }]} /><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => Promise.all([orders.refetch(), pendingOrders.refetch()])} /></Tooltip><Dropdown menu={{ items: [{ key: "a5", label: <Link href="/api/v1/production/blank?layout=a5">1 ficha en A5</Link> }, { key: "a4-2up", label: <Link href="/api/v1/production/blank?layout=a4-2up">2 fichas en A4</Link> }] }} trigger={["click"]}><Button icon={<FilePdfOutlined />}>Formato en blanco <DownOutlined /></Button></Dropdown></Space></div>
    {pendingOrders.isLoading || pendingOrders.error || pendingProductionOrders.length ? <Card className="section-card" title="Pedidos para producir" loading={pendingOrders.isLoading} extra={null}>
      {pendingOrders.error ? <Alert type="error" showIcon message="No se pudieron cargar los pedidos pendientes." description={pendingOrders.error.message} action={<Button size="small" onClick={() => pendingOrders.refetch()}>Reintentar</Button>} /> : null}
      <Space direction="vertical" size="small" style={{ width: "100%" }}>
        {pendingProductionOrders.map((order) => <div key={order.id} className="order-for-production-row">
          <div className="order-for-production-info">
            <strong>{order.number}</strong>
            <Typography.Text type="secondary">{order.customer.name} · {formatQuantity(order.pairs)} pares{order.missingRecipe ? " · Falta receta activa" : ""}</Typography.Text>
          </div>
          {permissions.includes("production.create") ? <Button type="primary" onClick={() => openProductionForOrder(order.id)}>Crear orden de producción</Button> : null}
        </div>)}
      </Space>
    </Card> : null}
    <Card className="section-card production-board-card" title={viewMode === "list" ? "Órdenes de producción" : "Tablero de producción"} extra={permissions.includes("production.create") ? <Space wrap><Button icon={<PlusOutlined />} onClick={() => setIntermediateOpen(true)}>Nuevo insumo elaborado</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Nuevo producto terminado</Button></Space> : null}>
      {orders.error ? <Alert type="error" showIcon message={orders.error.message} style={{ marginBottom: 16 }} /> : null}
      {viewMode === "list" ? <Table rowKey="id" size="middle" sticky={false} loading={orders.isLoading} columns={columns} dataSource={filteredOrders} expandable={{ expandedRowRender: (row) => <Table rowKey="id" size="small" sticky={false} pagination={false} columns={materialColumns} dataSource={row.materials} /> }} scroll={{ x: 1510 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32], showTotal: (total) => `${total} registros` }} locale={{ emptyText: <Empty description="Aún no hay órdenes de producción" /> }} /> : <ProductionKanban orders={filteredOrders} onMove={moveOrder} onOpen={(order) => { if (!permissions.includes("production.create") || !order.productVariant) return; openEdit(order); }} />}
    </Card>

    <Modal className="compact-form-modal" title="Nueva orden de producción" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} okText="Crear orden pendiente" confirmLoading={create.isPending} loading={options.isLoading} okButtonProps={{ disabled: !options.data || Boolean(options.error) }} width={1180} destroyOnHidden>
      {options.error ? <Alert type="error" showIcon message="No se pudieron cargar los datos del formulario." description={options.error.message} action={<Button size="small" onClick={() => options.refetch()}>Reintentar</Button>} style={{ marginBottom: 16 }} /> : null}
      <Form form={form} layout="vertical" onFinish={(values) => { if (!plannedPairs) { toast.error("Programa al menos una talla con pares."); return; } create.mutate(values); }} initialValues={{ recipeVersionId: requestedRecipeVersionId, priority: 2, plannedAt: dayjs(), sizeProgram: [], productionTurns: [], components: [], dailyProduction: [] }}>
        {requestedSalesOrderId && !recipeVersionId && options.data?.recipes.length ? <Alert type="info" showIcon message={`Pedido preseleccionado: ${options.data?.salesOrders.find((order) => order.id === requestedSalesOrderId)?.number ?? ""}`} description="Elige la formulación C1 y el pedido se vinculará automáticamente; también puedes continuar sin formulación." style={{ marginBottom: 12 }} /> : null}
        {!options.data?.recipes.length ? <Alert type="warning" showIcon message="No hay formulaciones activas." description="Puedes crear la orden sin formulación y asignarla después en Editar; sin ella no podrás liberarla ni iniciarla." style={{ marginBottom: 12 }} /> : null}
        <Divider titlePlacement="left">Orden y formulaciones</Divider>
        <div className="purchase-form-grid">
          <Form.Item name="warehouseId" label="Almacén" rules={[{ required: true }]}><CreatableSelect createLabel="Nuevo almacén" createDisabled={!permissions.includes("catalogs.manage")} onCreate={() => setQuickWarehouseOpen(true)} showSearch optionFilterProp="label" options={options.data?.warehouses.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} /></Form.Item>
          <Form.Item name="plannedAt" label="Fecha programada" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="priority" label="Prioridad" rules={[{ required: true }]}><Select options={[1, 2, 3].map((value) => ({ value, label: `Prioridad ${value}` }))} /></Form.Item>
          <Form.Item name="machineId" label="Máquina"><CreatableSelect createLabel="Nueva máquina" createDisabled={!permissions.includes("machinery.create")} onCreate={() => setQuickMachineOpen(true)} allowClear showSearch optionFilterProp="label" options={options.data?.machines.map((machine) => ({ value: machine.id, label: `${machine.code} · ${machine.name}${machine.status === "MAINTENANCE" ? " · En mantenimiento" : ""}` }))} /></Form.Item>
          <Form.Item name="recipeVersionId" label="Formulación C1" tooltip="Opcional. Sin formulación puedes crear y programar la orden, pero necesitarás asignar una antes de liberarla."><Select allowClear showSearch optionFilterProp="label" placeholder="Sin formulación" onChange={onRecipeChange} options={options.data?.recipes.filter((recipe) => recipe.versions[0]).map((recipe) => ({ value: recipe.versions[0].id, label: `${recipe.code} · ${recipe.name} · ${recipe.versions[0].yieldQuantity} pares` }))} /></Form.Item>
          <Form.Item name="secondaryRecipeVersionId" label="Formulación C2"><Select allowClear showSearch optionFilterProp="label" options={options.data?.recipes.filter((recipe) => recipe.productId === selectedRecipe?.productId && recipe.versions[0]?.id !== recipeVersionId).map((recipe) => ({ value: recipe.versions[0].id, label: `${recipe.code} · ${recipe.name} · ${recipe.versions[0].yieldQuantity} pares` }))} /></Form.Item>
          <Form.Item name="salesOrderIds" label="Pedidos" tooltip="Pedidos de cliente vinculados a la orden; puedes seleccionar varios."><Select mode="multiple" maxTagCount="responsive" allowClear showSearch optionFilterProp="label" placeholder={selectedRecipe ? "Selecciona uno o varios pedidos" : "Selecciona pedidos; sin formulación se usa el producto de sus líneas"} onChange={(value: string[]) => loadSalesOrders(value)} options={(options.data?.salesOrders ?? []).filter((order) => order.lines.length && (!selectedRecipe || order.lines.some((line) => allowedVariants.some((variant) => variant.id === line.productVariantId)))).map((order) => ({ value: order.id, label: `${order.number} · ${order.customer.name}${order.promisedAt ? ` · ${dayjs(order.promisedAt).format("DD/MM/YYYY")}` : ""}` }))} /></Form.Item>
          <Form.Item name="materialItemId" label="Material"><CreatableSelect createLabel="Nuevo material" createDisabled={!permissions.includes("inventory.create_item")} onCreate={() => setQuickMaterialOpen(true)} allowClear showSearch optionFilterProp="label" options={options.data?.materials.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} /></Form.Item>
        </div>
        {selectedRecipe ? <Alert
          type={firstProgramVariant?.secondaryColor && !secondaryRecipe ? "warning" : "info"}
          showIcon
          message={`${plannedPairs} pares programados · C1 rinde ${new Decimal(selectedRecipe.versions[0].yieldQuantity).toFixed(0)} pares${secondaryRecipe ? ` · C2 rinde ${new Decimal(secondaryRecipe.versions[0].yieldQuantity).toFixed(0)} pares` : ""}`}
          description={firstProgramVariant?.secondaryColor && !secondaryRecipe
            ? "La variante bicolor requiere seleccionar la formulación C2."
            : <Space size={[4, 4]} wrap><Typography.Text>Consumo al iniciar:</Typography.Text>{plannedRecipeConsumption.length ? plannedRecipeConsumption.map((item) => <Tag key={item.code}>{item.code}: {formatQuantity(item.quantity)} {item.unit}</Tag>) : <Typography.Text type="secondary">agrega las tallas y pares para calcularlo</Typography.Text>}</Space>}
          style={{ marginBottom: 12 }}
        /> : null}
        <ProductionDetailsFields form={form} variants={allowedVariants} materials={options.data?.materials ?? []} operators={options.data?.operators ?? []} customerBrands={createBrands} canCreateItem={permissions.includes("inventory.create_item")} />
      </Form>
    </Modal>

    <Modal className="compact-form-modal" title="Nueva orden de insumo elaborado" open={intermediateOpen} onCancel={() => setIntermediateOpen(false)} onOk={() => intermediateForm.submit()} okText="Crear orden pendiente" confirmLoading={createIntermediate.isPending} loading={options.isLoading} okButtonProps={{ disabled: !options.data || Boolean(options.error) }} width={880} destroyOnHidden>
      {options.error ? <Alert type="error" showIcon message="No se pudieron cargar los datos del formulario." description={options.error.message} action={<Button size="small" onClick={() => options.refetch()}>Reintentar</Button>} style={{ marginBottom: 16 }} /> : null}
      <Alert type="info" showIcon message="Proceso formal con costos productivos" description="Al iniciar se consumirán los ingredientes. Al finalizar, el costo de materiales, mano de obra, energía, agua y maquinaria quedará incorporado al costo promedio del insumo resultante." style={{ marginBottom: 16 }} />
      <Form form={intermediateForm} layout="vertical" onFinish={(values) => createIntermediate.mutate(values)} initialValues={{ recipeVersionId: requestedIntermediate ? requestedRecipeVersionId : undefined, priority: 2, plannedAt: dayjs() }}>
        <div className="modal-form-grid modal-form-grid-2">
          <Form.Item name="warehouseId" label="Almacén" rules={[{ required: true }]}><CreatableSelect createLabel="Nuevo almacén" createDisabled={!permissions.includes("catalogs.manage")} onCreate={() => setQuickWarehouseOpen(true)} showSearch optionFilterProp="label" options={options.data?.warehouses.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} /></Form.Item>
          <Form.Item name="plannedAt" label="Fecha programada" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item>
          <Form.Item className="form-span-all" name="recipeVersionId" label="Receta del insumo" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" onChange={(id) => { const recipe = options.data?.intermediateRecipes.find((item) => item.versions[0]?.id === id); intermediateForm.setFieldValue("plannedQuantity", recipe ? Number(recipe.versions[0].yieldQuantity) : undefined); intermediateForm.setFieldValue("outputLotCode", undefined); }} options={options.data?.intermediateRecipes.filter((recipe) => recipe.versions[0]).map((recipe) => ({ value: recipe.versions[0].id, label: `${recipe.code} · ${recipe.outputItem.code} · ${recipe.outputItem.name} · rinde ${recipe.versions[0].yieldQuantity} ${recipe.outputItem.unit.symbol}` }))} /></Form.Item>
          <Form.Item name="plannedQuantity" label={`Cantidad planificada${selectedIntermediateRecipe ? ` (${selectedIntermediateRecipe.outputItem.unit.symbol})` : ""}`} rules={[{ required: true }]}><InputNumber min={0.001} precision={QUANTITY_PRECISION} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="priority" label="Prioridad" rules={[{ required: true }]}><Select options={[1, 2, 3].map((value) => ({ value, label: `Prioridad ${value}` }))} /></Form.Item>
          <Form.Item name="machineId" label="Máquina"><CreatableSelect createLabel="Nueva máquina" createDisabled={!permissions.includes("machinery.create")} onCreate={() => setQuickMachineOpen(true)} allowClear showSearch optionFilterProp="label" options={options.data?.machines.map((machine) => ({ value: machine.id, label: `${machine.code} · ${machine.name}${machine.status === "MAINTENANCE" ? " · En mantenimiento" : ""}` }))} /></Form.Item>
          <Form.Item name="operatorName" label="Operario"><Select allowClear showSearch optionFilterProp="label" placeholder="Selecciona un operario" options={options.data?.operators.map((operator) => ({ value: operator.name, label: operator.name }))} /></Form.Item>
          {selectedIntermediateRecipe?.outputItem.lotTrackingMode !== "NONE" ? <Form.Item name="outputLotCode" label="Lote de salida" rules={selectedIntermediateRecipe?.outputItem.lotTrackingMode === "REQUIRED" ? [{ required: true }] : undefined}><Input maxLength={120} /></Form.Item> : null}
        </div>
        {selectedIntermediateVersion ? <Alert type="success" showIcon message={`${formatQuantity(intermediateRuns)} ejecuciones de receta · costos productivos S/ ${intermediateDirectCost.toFixed(2)}`} description={<Space size={[4, 4]} wrap>{selectedIntermediateVersion.ingredients.map((ingredient) => <Tag key={ingredient.item.id}>{ingredient.item.code}: {formatQuantity(new Decimal(ingredient.quantity).mul(intermediateRuns))} {ingredient.item.unit.symbol}</Tag>)}</Space>} /> : null}
      </Form>
    </Modal>

    <Modal className="compact-form-modal" title={`Editar ${editOrder?.number ?? "orden"}`} open={Boolean(editOrder)} onCancel={() => { setEditOrder(undefined); editPreparedOrderId.current = undefined; editForm.resetFields(); }} onOk={() => editForm.submit()} okText="Guardar cambios" confirmLoading={update.isPending} loading={options.isLoading} okButtonProps={{ disabled: !options.data || Boolean(options.error) }} width={1180} destroyOnHidden>
      {options.error ? <Alert type="error" showIcon message="No se pudieron cargar los datos del formulario." description={options.error.message} action={<Button size="small" onClick={() => options.refetch()}>Reintentar</Button>} style={{ marginBottom: 16 }} /> : null}
      <Form form={editForm} layout="vertical" onFinish={(values) => editOrder && update.mutate({ id: editOrder.id, values })}>
        {editOrder?.productVariant ? <>
          <Alert type="info" showIcon message={`${editOrder.recipeVersion ? `${editOrder.recipeVersion.recipe.name}${editOrder.secondaryRecipeVersion ? ` + ${editOrder.secondaryRecipeVersion.recipe.name}` : ""}` : "Sin formulación asignada"} · ${editOrder.productVariant.product.matrixCode} · ${colorLabel(editOrder.productVariant)}`} style={{ marginBottom: 12 }} />
          <div className="modal-form-grid modal-form-grid-2">
            <Form.Item name="recipeVersionId" label="Formulación C1" tooltip="Requerida para liberar e iniciar la orden."><Select allowClear showSearch optionFilterProp="label" disabled={editOrder.status !== "DRAFT"} placeholder="Sin formulación" options={(options.data?.recipes ?? []).filter((recipe) => recipe.productId === editOrder.productVariant!.product.id && recipe.versions[0]).map((recipe) => ({ value: recipe.versions[0].id, label: `${recipe.code} · ${recipe.name} · ${recipe.versions[0].yieldQuantity} pares` }))} /></Form.Item>
            <Form.Item name="secondaryRecipeVersionId" label="Formulación C2"><Select allowClear showSearch optionFilterProp="label" disabled={editOrder.status !== "DRAFT"} placeholder="Sin formulación C2" options={(options.data?.recipes ?? []).filter((recipe) => recipe.productId === editOrder.productVariant!.product.id && recipe.versions[0]?.id !== editRecipeVersionId).map((recipe) => ({ value: recipe.versions[0].id, label: `${recipe.code} · ${recipe.name} · ${recipe.versions[0].yieldQuantity} pares` }))} /></Form.Item>
          </div>
        </> : null}
        <ProductionDetailsFields form={editForm} variants={editVariants} materials={options.data?.materials ?? []} operators={options.data?.operators ?? []} customerBrands={editBrands} structureLocked={editOrder?.status !== "DRAFT"} canCreateItem={permissions.includes("inventory.create_item")} />
      </Form>
    </Modal>

    <Modal className="compact-form-modal" title={`Finalizar ${completeOrder?.number ?? "orden"}`} open={Boolean(completeOrder)} onCancel={() => setCompleteOrder(undefined)} onOk={() => completeForm.submit()} okText={completeOrder?.targetType === "INTERMEDIATE" ? "Ingresar insumo al almacén" : "Ingresar productos terminados"} confirmLoading={transition.isPending} width={820} destroyOnHidden>
      <Alert type="warning" showIcon message="Confirma la producción buena y la merma real del proceso." description={completeOrder?.targetType === "INTERMEDIATE" ? `El costo de materiales más S/ ${new Decimal(completeOrder.laborTariff).add(completeOrder.energyTariff).add(completeOrder.waterTariff).add(completeOrder.machineryCost).toFixed(2)} de costos productivos se incorporará al valor del insumo.` : `Total a ingresar: ${completeOutputs.reduce((sum, item) => sum + Number(item?.quantity ?? 0), 0).toFixed(0)} pares. La merma se informa ahora porque puede variar en cada orden.`} style={{ marginBottom: 16 }} />
      <Form form={completeForm} layout="vertical" onFinish={(values) => completeOrder && transition.mutate({ id: completeOrder.id, action: "complete", body: values })}>
        {completeOrder?.targetType === "INTERMEDIATE" ? <Form.Item name="producedQuantity" label={`Cantidad obtenida (${completeOrder.outputItem?.unit.symbol ?? "und."})`} rules={[{ required: true }]}><InputNumber min={0.001} max={Number(completeOrder.plannedQuantity)} precision={QUANTITY_PRECISION} style={{ width: "100%" }} /></Form.Item> : <Form.List name="outputs">{(fields) => <Space direction="vertical" style={{ width: "100%" }}>{fields.map((field) => { const variantId = completeOutputs[field.name]?.productVariantId; const schedule = completeOrder?.sizeProgram?.find((item) => item.productVariantId === variantId); return <div key={field.key} className="purchase-form-grid"><Form.Item {...field} name={[field.name, "productVariantId"]} hidden><Input /></Form.Item><Form.Item label="SKU / talla"><Input disabled value={schedule ? `${schedule.sku} · Talla ${schedule.size}` : completeOrder?.productVariant?.sku} /></Form.Item><Form.Item {...field} name={[field.name, "quantity"]} label="Cantidad buena" rules={[{ required: true }]}><InputNumber min={0} max={schedule?.requestedPairs ? Number(schedule.requestedPairs) : undefined} precision={0} style={{ width: "100%" }} /></Form.Item></div>; })}</Space>}</Form.List>}
        <Divider titlePlacement="left">Merma real por material</Divider>
        <Form.List name="waste">{(fields) => <Space direction="vertical" style={{ width: "100%" }}>{fields.map((field) => { const material = completeOrder?.materials[field.name]; return <div key={field.key} className="purchase-form-grid"><Form.Item {...field} name={[field.name, "productionMaterialId"]} hidden><Input /></Form.Item><Form.Item label="Material"><Input disabled value={material ? `${material.item.code} · ${material.item.name}` : ""} /></Form.Item><Form.Item {...field} name={[field.name, "quantity"]} label={`Merma real${material ? ` (${material.item.unit.symbol})` : ""}`} rules={[{ required: true }]}><InputNumber min={0} max={material ? Number(material.consumedQuantity) : undefined} precision={QUANTITY_PRECISION} style={{ width: "100%" }} /></Form.Item></div>; })}</Space>}</Form.List>
      </Form>
    </Modal>
    <WarehouseQuickCreateModal open={quickWarehouseOpen} onCancel={() => setQuickWarehouseOpen(false)} onCreated={(warehouse) => { if (intermediateOpen) intermediateForm.setFieldValue("warehouseId", warehouse.id); else form.setFieldValue("warehouseId", warehouse.id); setQuickWarehouseOpen(false); }} />
    <MachineQuickCreateModal open={quickMachineOpen} onCancel={() => setQuickMachineOpen(false)} onCreated={(machine) => { if (intermediateOpen) intermediateForm.setFieldValue("machineId", machine.id); else form.setFieldValue("machineId", machine.id); setQuickMachineOpen(false); }} />
    <ItemQuickCreateModal open={quickMaterialOpen} defaultType="RAW_MATERIAL" onCancel={() => setQuickMaterialOpen(false)} onCreated={(item) => { form.setFieldValue("materialItemId", item.id); setQuickMaterialOpen(false); }} />
    <PdfPreviewModal target={pdfPreview} onClose={() => setPdfPreview(null)} />
  </>;
}
